"""The Hyperliquid collector and the minute store (no network: the API is faked)."""

import json
from collections.abc import Mapping
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from spillover.ingest.config import SeriesSpec
from spillover.ingest.http import FetchError, http_post_json
from spillover.ingest.hyperliquid import (
    INTERVAL_MS,
    MAX_CANDLES,
    Candle,
    HyperliquidError,
    fetch_candles,
    parse_candles,
)
from spillover.minutes import (
    MIN_MINUTES_PER_DAY,
    MinuteError,
    collect_hyperliquid,
    coverage,
    daily_closes,
    file_name,
    files_for,
    merge_candles,
    move_around,
    parse_file_name,
    read_minutes,
)

T0 = datetime(2026, 11, 27, 0, 0, tzinfo=UTC)  # a Friday


def ms(when: datetime) -> int:
    return int(when.timestamp() * 1000)


def row(t: int, close: float = 100.0, coin: str = "BTC") -> dict[str, Any]:
    return {
        "t": t,
        "T": t + INTERVAL_MS - 1,
        "s": coin,
        "i": "1m",
        "o": str(close),
        "c": str(close),
        "h": str(close + 1),
        "l": str(close - 1),
        "v": "1.5",
        "n": 7,
    }


def candles(start: datetime, n: int, price: float = 100.0, step: float = 0.0) -> list[Candle]:
    return [
        Candle(ms(start) + i * INTERVAL_MS, p, p + 1, p - 1, p, 1.0, 3)
        for i in range(n)
        for p in [price + step * i]
    ]


# --- parsing and paging --------------------------------------------------------------------------


def test_candles_are_parsed_sorted_and_deduplicated() -> None:
    t = ms(T0)
    got = parse_candles(json.dumps([row(t + INTERVAL_MS), row(t), row(t)]), "BTC")
    assert [c.t for c in got] == [t, t + INTERVAL_MS]
    assert got[0].close == 100.0 and got[0].trades == 7


@pytest.mark.parametrize(
    ("change", "problem"),
    [
        ({"s": "ETH"}, "not BTC"),
        ({"t": ms(T0) + 5}, "whole minute"),
        ({"c": "-1", "l": "-2"}, "non-positive"),
        ({"h": "50"}, "high and low"),
        ({"o": "abc"}, "not a number"),
    ],
)
def test_a_malformed_candle_rejects_the_whole_answer(change: dict[str, Any], problem: str) -> None:
    with pytest.raises(HyperliquidError, match=problem):
        parse_candles(json.dumps([{**row(ms(T0)), **change}]), "BTC")


def test_not_json_or_not_a_list_is_refused() -> None:
    with pytest.raises(HyperliquidError):
        parse_candles("<html>", "BTC")
    with pytest.raises(HyperliquidError):
        parse_candles('{"error": 1}', "BTC")


def test_a_long_range_is_read_in_pages() -> None:
    start = ms(T0)
    total = MAX_CANDLES + 10
    calls: list[Mapping[str, Any]] = []

    def post(url: str, body: Mapping[str, Any]) -> str:
        calls.append(body)
        lo = int(body["req"]["startTime"])
        first = (lo - start) // INTERVAL_MS
        return json.dumps(
            [row(start + i * INTERVAL_MS) for i in range(first, min(first + MAX_CANDLES, total))]
        )

    got = fetch_candles(post, "BTC", start, start + total * INTERVAL_MS)
    assert len(got) == total and len(calls) == 2
    assert calls[0]["type"] == "candleSnapshot" and calls[0]["req"]["interval"] == "1m"


def test_a_bad_market_name_is_refused_before_any_request() -> None:
    with pytest.raises(HyperliquidError):
        fetch_candles(lambda u, b: "[]", "BTC/../x", 0, 1)


def test_post_refuses_plain_http() -> None:
    with pytest.raises(FetchError, match="https"):
        http_post_json("http://api.example/info", {})


# --- the store -----------------------------------------------------------------------------------


def test_only_closed_minutes_are_stored_and_split_by_month(tmp_path: Path) -> None:
    start = datetime(2026, 11, 30, 23, 58, tzinfo=UTC)
    batch = candles(start, 4)  # 23:58, 23:59 in November; 00:00, 00:01 in December
    now = start + timedelta(minutes=3, seconds=30)  # 00:01 is still open
    changed = merge_candles(tmp_path, "hyperliquid", "BTC", batch, now)
    assert sorted(p.name for p in changed) == [
        "hyperliquid__BTC__2026-11.parquet",
        "hyperliquid__BTC__2026-12.parquet",
    ]
    assert len(read_minutes(tmp_path, "hyperliquid", "BTC")) == 3


def test_a_merge_replaces_a_corrected_minute_and_never_drops_one(tmp_path: Path) -> None:
    now = T0 + timedelta(hours=1)
    merge_candles(tmp_path, "hyperliquid", "BTC", candles(T0, 10), now)
    fixed = [Candle(ms(T0), 99.0, 100.0, 98.0, 99.5, 2.0, 4)]
    assert merge_candles(tmp_path, "hyperliquid", "BTC", fixed, now)
    df = read_minutes(tmp_path, "hyperliquid", "BTC")
    assert len(df) == 10 and df["close"][0] == 99.5
    # The same candles again change nothing.
    assert merge_candles(tmp_path, "hyperliquid", "BTC", fixed, now) == []


def test_reads_are_limited_to_the_range_asked(tmp_path: Path) -> None:
    merge_candles(tmp_path, "hyperliquid", "ETH", candles(T0, 60), T0 + timedelta(hours=2))
    df = read_minutes(
        tmp_path, "hyperliquid", "ETH", T0 + timedelta(minutes=10), T0 + timedelta(minutes=20)
    )
    assert len(df) == 10
    assert read_minutes(tmp_path, "hyperliquid", "SOL").is_empty()


def test_daily_closes_cover_weekends_and_skip_thin_or_unfinished_days(tmp_path: Path) -> None:
    friday, saturday, sunday = T0, T0 + timedelta(days=1), T0 + timedelta(days=2)
    data = candles(friday, 1440, 100.0)
    data += candles(saturday, 1440, 110.0)
    data += candles(sunday, MIN_MINUTES_PER_DAY - 1, 120.0)  # too many minutes missing
    monday = T0 + timedelta(days=3)
    data += candles(monday, 1440, 130.0)
    merge_candles(tmp_path, "hyperliquid", "BTC", data, monday + timedelta(days=2))
    closes = daily_closes(tmp_path, "hyperliquid", "BTC", today=monday.date())
    assert closes == {date(2026, 11, 27): 100.0, date(2026, 11, 28): 110.0}


def test_the_move_around_a_moment_uses_closes_before_and_after(tmp_path: Path) -> None:
    merge_candles(
        tmp_path, "hyperliquid", "BTC", candles(T0, 120, 100.0, 0.5), T0 + timedelta(hours=3)
    )
    df = read_minutes(tmp_path, "hyperliquid", "BTC")
    at = T0 + timedelta(minutes=60)
    move = move_around(df, at, timedelta(minutes=30), timedelta(minutes=30))
    # The close at a time is the close of the minute that ended then (opened a minute earlier).
    assert move.before == pytest.approx((100 + 0.5 * 59) / (100 + 0.5 * 29) - 1)
    assert move.after == pytest.approx((100 + 0.5 * 89) / (100 + 0.5 * 59) - 1)
    far = move_around(df, T0 + timedelta(hours=5), timedelta(minutes=5), timedelta(minutes=5))
    assert far.before is None and far.after is None


def test_file_names_round_trip_and_unknown_sources_are_refused() -> None:
    assert (
        file_name("hyperliquid", "xyz:TSLA", "2026-11") == "hyperliquid__xyz_TSLA__2026-11.parquet"
    )
    assert parse_file_name("hyperliquid__BTC__2026-11.parquet") == ("hyperliquid", "BTC", "2026-11")
    with pytest.raises(MinuteError, match="unknown"):
        file_name("alpaca", "AAPL", "2026-11")
    with pytest.raises(MinuteError):
        parse_file_name("../../etc/passwd")


def test_only_public_sources_are_listed_for_the_public_release(tmp_path: Path) -> None:
    changed = merge_candles(tmp_path, "hyperliquid", "BTC", candles(T0, 5), T0 + timedelta(1))
    assert files_for(tmp_path, "public", changed) == changed
    assert files_for(tmp_path, "restricted", changed) == []
    (tmp_path / "mystery__X__2026-11.parquet").write_bytes(b"")
    with pytest.raises(MinuteError, match="unknown"):
        files_for(tmp_path, "public")


def test_coverage_counts_minutes_and_gaps(tmp_path: Path) -> None:
    batch = candles(T0, 10) + candles(T0 + timedelta(minutes=30), 5)
    merge_candles(tmp_path, "hyperliquid", "BTC", batch, T0 + timedelta(hours=1))
    [cov] = coverage(tmp_path)
    assert cov.minutes == 15 and cov.gaps == 1


# --- collecting -----------------------------------------------------------------------------------


def fake_api(now: datetime, coins: dict[str, int]) -> Any:
    """An API that has the last ``n`` closed minutes (plus the open one) for each coin."""

    def post(url: str, body: Mapping[str, Any]) -> str:
        req = body["req"]
        coin = req["coin"]
        if coin not in coins:
            raise FetchError("POST failed: HTTP 500")
        end = ms(now) - ms(now) % INTERVAL_MS
        have = range(end - coins[coin] * INTERVAL_MS, end + 1, INTERVAL_MS)
        return json.dumps(
            [row(t, coin=coin) for t in have if req["startTime"] <= t <= req["endTime"]]
        )

    return post


def test_collecting_resumes_after_the_last_saved_minute(tmp_path: Path) -> None:
    now = T0 + timedelta(hours=10, seconds=30)
    first = collect_hyperliquid(fake_api(now, {"BTC": 600}), tmp_path, ["BTC"], now)
    assert first[0].error is None and first[0].lost is None
    stored = len(read_minutes(tmp_path, "hyperliquid", "BTC"))
    assert stored == 600
    later = now + timedelta(minutes=30)
    second = collect_hyperliquid(fake_api(later, {"BTC": 600}), tmp_path, ["BTC"], later)
    assert second[0].candles == 31  # 30 new closed minutes and the one still open
    assert len(read_minutes(tmp_path, "hyperliquid", "BTC")) == stored + 30


def test_one_failing_market_does_not_stop_the_others(tmp_path: Path) -> None:
    now = T0 + timedelta(hours=1)
    got = collect_hyperliquid(fake_api(now, {"BTC": 10}), tmp_path, ["ETH", "BTC"], now)
    assert got[0].error is not None and got[1].error is None and got[1].changed


def test_minutes_that_aged_out_of_the_api_are_reported(tmp_path: Path) -> None:
    old = T0 - timedelta(days=10)
    merge_candles(tmp_path, "hyperliquid", "BTC", candles(old, 5), old + timedelta(hours=1))
    now = T0
    [got] = collect_hyperliquid(fake_api(now, {"BTC": 50}), tmp_path, ["BTC"], now)
    assert got.lost is not None and got.lost > timedelta(days=6)


def test_a_minutes_series_needs_a_source_and_market() -> None:
    assert SeriesSpec(symbol="BTC", provider="minutes", id="hyperliquid/BTC").id
    with pytest.raises(ValueError, match="source"):
        SeriesSpec(symbol="BTC", provider="minutes", id="BTC")
