"""The minute store: 1-minute candles as one Parquet file per source, market and month.

Files are named ``<source>__<market>__<YYYY-MM>.parquet`` and sit flat in one folder, so the same
names work on disk and as assets on a GitHub release. DuckDB reads them in place: there is no
database server, and anyone can download the files and run the same queries.

Where a file may be published depends on its source's terms, which is recorded here and enforced
before anything is uploaded:

* ``public`` sources (Hyperliquid's on-chain markets) go to the public ``minute-data`` release.
* ``restricted`` sources (most stock data, which may not be passed on) go only to private
  storage such as Cloudflare R2, and only their derived results are ever published.

Only closed candles are stored (the minute in progress is left for the next run), and a candle
already stored is replaced only by a newer copy of the same minute, never removed.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Literal

import duckdb
import polars as pl

from spillover.ingest.http import FetchError
from spillover.ingest.hyperliquid import (
    INTERVAL_MS,
    MAX_CANDLES,
    Candle,
    HyperliquidError,
    Poster,
    check_coin,
    fetch_candles,
)

MINUTES_DIR = Path("data/minutes")
License = Literal["public", "restricted"]


@dataclass(frozen=True)
class Source:
    license: License
    terms: str


# Every source the store accepts. A new one says up front where its files may go.
SOURCES: dict[str, Source] = {
    "hyperliquid": Source(
        "public",
        "Public on-chain market data from Hyperliquid's info API. Saved as received; check the "
        "venue's terms before using it for anything beyond research.",
    ),
}

SCHEMA = {
    "ts": pl.Datetime("ms", "UTC"),
    "open": pl.Float64,
    "high": pl.Float64,
    "low": pl.Float64,
    "close": pl.Float64,
    "volume": pl.Float64,
    "trades": pl.Int64,
}
_FILE = re.compile(r"^([a-z0-9]+)__([A-Za-z0-9_]+)__(\d{4}-\d{2})\.parquet$")
# A day's close counts only if most of its minutes are there: a close from a day with a long gap
# would be stale. 90% of 1,440 minutes.
MIN_MINUTES_PER_DAY = 1296


class MinuteError(RuntimeError):
    """A file is misnamed, from an unknown source, or would go somewhere its terms forbid."""


def _source(name: str) -> Source:
    try:
        return SOURCES[name]
    except KeyError:
        raise MinuteError(
            f"unknown minute-data source {name!r} (known: {sorted(SOURCES)})"
        ) from None


def slug(coin: str) -> str:
    """A market name as it appears in a file name ("xyz:TSLA" becomes "xyz_TSLA")."""
    return check_coin(coin).replace(":", "_")


def file_name(source: str, coin: str, month: str) -> str:
    _source(source)
    return f"{source}__{slug(coin)}__{month}.parquet"


def parse_file_name(name: str) -> tuple[str, str, str]:
    """(source, market slug, month) from a file name; rejects anything else."""
    m = _FILE.match(name)
    if m is None:
        raise MinuteError(f"not a minute-store file name: {name!r}")
    _source(m.group(1))
    return m.group(1), m.group(2), m.group(3)


def _frame(candles: Iterable[Candle]) -> pl.DataFrame:
    rows = [
        {
            "ts": datetime.fromtimestamp(c.t / 1000, UTC),
            "open": c.open,
            "high": c.high,
            "low": c.low,
            "close": c.close,
            "volume": c.volume,
            "trades": c.trades,
        }
        for c in candles
    ]
    return pl.DataFrame(rows, schema=SCHEMA)


def merge_candles(
    root: Path, source: str, coin: str, candles: list[Candle], now: datetime
) -> list[Path]:
    """Add candles to their months' files. Returns the files that changed.

    The minute still in progress at ``now`` is skipped. A minute already stored is replaced by
    the newer copy (the venue may correct a candle), and nothing stored is ever dropped.
    """
    cutoff = int(now.timestamp() * 1000) - INTERVAL_MS
    closed = [c for c in candles if c.t <= cutoff]
    if not closed:
        return []
    new = _frame(closed).with_columns(pl.col("ts").dt.strftime("%Y-%m").alias("month"))
    root.mkdir(parents=True, exist_ok=True)
    changed: list[Path] = []
    for (month,), part in new.group_by("month", maintain_order=True):
        path = root / file_name(source, coin, str(month))
        fresh = part.drop("month")
        if path.exists():
            old = pl.read_parquet(path).cast(SCHEMA)  # pyright: ignore[reportArgumentType]
            merged = (
                pl.concat([old, fresh])
                .unique(subset="ts", keep="last", maintain_order=True)
                .sort("ts")
            )
            if merged.equals(old):
                continue
        else:
            merged = fresh.sort("ts")
        tmp = path.with_suffix(".parquet.tmp")
        merged.write_parquet(tmp, compression="zstd")
        tmp.replace(path)
        changed.append(path)
    return changed


def _glob(root: Path, source: str, coin: str) -> list[str]:
    return sorted(str(p) for p in root.glob(f"{source}__{slug(coin)}__*.parquet"))


def read_minutes(
    root: Path, source: str, coin: str, start: datetime | None = None, end: datetime | None = None
) -> pl.DataFrame:
    """Candles for one market in [start, end), oldest first, read with DuckDB."""
    files = _glob(root, source, coin)
    if not files:
        return pl.DataFrame(schema=SCHEMA)
    lo = start or datetime(1970, 1, 1, tzinfo=UTC)
    hi = end or datetime(9999, 1, 1, tzinfo=UTC)
    with duckdb.connect() as con:
        con.execute("SET TimeZone = 'UTC'")
        rel = con.sql(
            "SELECT * FROM read_parquet(?) WHERE ts >= ? AND ts < ? ORDER BY ts",
            params=[files, lo, hi],
        )
        assert rel is not None
        table = rel.to_arrow_table()
    frame = pl.from_arrow(table)
    assert isinstance(frame, pl.DataFrame)
    return frame.cast(SCHEMA)  # pyright: ignore[reportArgumentType]


def last_time(root: Path, source: str, coin: str) -> datetime | None:
    """The newest stored minute for a market, or None if nothing is stored."""
    files = _glob(root, source, coin)
    if not files:
        return None
    newest = pl.read_parquet(files[-1])["ts"].max()
    assert newest is None or isinstance(newest, datetime)
    return newest


def daily_closes(root: Path, source: str, coin: str, today: date) -> dict[date, float]:
    """One close per UTC calendar day, every day of the week (the 24/7 calendar).

    A day's close is its last minute's close. Days before ``today`` only, and only days with at
    least ``MIN_MINUTES_PER_DAY`` minutes, so a close is never stale.
    """
    df = read_minutes(root, source, coin)
    if df.is_empty():
        return {}
    days = (
        df.with_columns(pl.col("ts").dt.date().alias("day"))
        .group_by("day")
        .agg(pl.len().alias("n"), pl.col("close").sort_by("ts").last().alias("close"))
        .filter((pl.col("n") >= MIN_MINUTES_PER_DAY) & (pl.col("day") < today))
        .sort("day")
    )
    return dict(zip(days["day"].to_list(), days["close"].to_list(), strict=True))


@dataclass(frozen=True)
class Move:
    before: float | None  # return from ``at - window`` to ``at``
    after: float | None  # return from ``at`` to ``at + window``


def move_around(df: pl.DataFrame, at: datetime, before: timedelta, after: timedelta) -> Move:
    """Price change just before and just after a moment (a headline's first-seen time).

    Uses the close of the last minute that ended at or before each point. A side is None when
    the store has no minute within five minutes of a point it needs.
    """

    def price(when: datetime) -> float | None:
        # The candle that opens at ``when - 1 min`` closes at ``when``.
        hit = df.filter(
            (pl.col("ts") <= when - timedelta(minutes=1))
            & (pl.col("ts") > when - timedelta(minutes=6))
        )
        return None if hit.is_empty() else float(hit["close"][-1])

    p0, p_at, p1 = price(at - before), price(at), price(at + after)
    return Move(
        before=None if p0 is None or p_at is None else p_at / p0 - 1.0,
        after=None if p_at is None or p1 is None else p1 / p_at - 1.0,
    )


def files_for(root: Path, license: License, only: Iterable[Path] | None = None) -> list[Path]:
    """Store files whose source's terms allow ``license`` storage (all of them, or ``only``)."""
    paths = sorted(only) if only is not None else sorted(root.glob("*.parquet"))
    out: list[Path] = []
    for p in paths:
        source, _, _ = parse_file_name(p.name)
        if SOURCES[source].license == license:
            out.append(p)
    return out


@dataclass(frozen=True)
class Coverage:
    file: str
    first: datetime
    last: datetime
    minutes: int
    gaps: int  # runs of one or more missing minutes inside the file


def coverage(root: Path) -> list[Coverage]:
    out: list[Coverage] = []
    for p in sorted(root.glob("*.parquet")):
        parse_file_name(p.name)
        ts = pl.read_parquet(p, columns=["ts"])["ts"].sort()
        if ts.is_empty():
            continue
        steps = ts.diff().drop_nulls()
        gaps = int((steps > timedelta(minutes=1)).sum())
        first, last = ts[0], ts[-1]
        assert isinstance(first, datetime) and isinstance(last, datetime)
        out.append(Coverage(p.name, first, last, ts.len(), gaps))
    return out


@dataclass(frozen=True)
class Collected:
    coin: str
    candles: int
    changed: list[Path]
    lost: timedelta | None  # history that aged out of the API before it could be saved
    error: str | None


def collect_hyperliquid(
    post: Poster, root: Path, coins: list[str], now: datetime
) -> list[Collected]:
    """Fetch every 1-minute candle since the last stored one, for each market, and store them.

    One market failing never stops the others. If the last run was so long ago that the API no
    longer has the minutes in between, the size of that hole is reported (it cannot be refilled
    from this API).
    """
    end_ms = int(now.timestamp() * 1000)
    oldest_kept = end_ms - MAX_CANDLES * INTERVAL_MS
    out: list[Collected] = []
    for coin in coins:
        last = last_time(root, "hyperliquid", coin)
        start_ms = oldest_kept
        lost: timedelta | None = None
        if last is not None:
            resume = int(last.timestamp() * 1000) + INTERVAL_MS
            if resume < oldest_kept:
                lost = timedelta(milliseconds=oldest_kept - resume)
            start_ms = max(resume, oldest_kept)
        try:
            candles = fetch_candles(post, coin, start_ms, end_ms)
        except (FetchError, HyperliquidError) as exc:
            out.append(Collected(coin, 0, [], lost, str(exc)[:160]))
            continue
        changed = merge_candles(root, "hyperliquid", coin, candles, now)
        out.append(Collected(coin, len(candles), changed, lost, None))
    return out
