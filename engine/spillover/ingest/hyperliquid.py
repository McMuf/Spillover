"""1-minute candles for perpetual futures from Hyperliquid's public info API (no key, free).

The API keeps only about the most recent 5,000 candles per market and interval, which for
1-minute candles is roughly three and a half days. History therefore has to be saved as it
happens: the ``minutes`` workflow calls this every few hours and adds the new candles to the
minute store (``spillover.minutes``). Prices are perpetual-futures prices, which trade around the
clock, every day of the year.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

INFO_URL = "https://api.hyperliquid.xyz/info"
INTERVAL = "1m"
INTERVAL_MS = 60_000
MAX_CANDLES = 5_000  # what the API keeps; also the most one request returns
# A market name: "BTC", or a builder-deployed market such as "xyz:TSLA".
COIN = re.compile(r"^[A-Za-z0-9]{1,20}(:[A-Za-z0-9]{1,20})?$")

Poster = Callable[[str, Mapping[str, Any]], str]


class HyperliquidError(RuntimeError):
    """The API answered with something that is not a valid list of candles."""


@dataclass(frozen=True)
class Candle:
    t: int  # open time, milliseconds since the epoch (UTC)
    open: float
    high: float
    low: float
    close: float
    volume: float  # in units of the coin
    trades: int


def check_coin(coin: str) -> str:
    if not COIN.match(coin):
        raise HyperliquidError(f"not a market name: {coin!r}")
    return coin


def candle_request(coin: str, start_ms: int, end_ms: int) -> dict[str, Any]:
    return {
        "type": "candleSnapshot",
        "req": {
            "coin": check_coin(coin),
            "interval": INTERVAL,
            "startTime": start_ms,
            "endTime": end_ms,
        },
    }


def _num(row: Mapping[str, Any], key: str) -> float:
    try:
        value = float(row[key])
    except (KeyError, TypeError, ValueError):
        raise HyperliquidError(f"candle field {key!r} missing or not a number") from None
    if value != value or value in (float("inf"), float("-inf")):
        raise HyperliquidError(f"candle field {key!r} is not finite")
    return value


def parse_candles(payload: str, coin: str) -> list[Candle]:
    """Validated candles, oldest first. Anything malformed rejects the whole answer."""
    try:
        rows = json.loads(payload)
    except ValueError:
        raise HyperliquidError("the answer is not JSON") from None
    if not isinstance(rows, list):
        raise HyperliquidError("expected a list of candles")
    out: dict[int, Candle] = {}
    for raw in rows:  # pyright: ignore[reportUnknownVariableType]
        if not isinstance(raw, dict):
            raise HyperliquidError("a candle is not an object")
        row: dict[str, Any] = raw  # pyright: ignore[reportUnknownVariableType]
        if row.get("s") != coin or row.get("i") != INTERVAL:
            raise HyperliquidError(f"a candle for {row.get('s')!r}/{row.get('i')!r}, not {coin}")
        t = int(_num(row, "t"))
        if t % INTERVAL_MS:
            raise HyperliquidError("a candle does not start on a whole minute")
        o, h, lo, c, v = (_num(row, k) for k in ("o", "h", "l", "c", "v"))
        if min(o, h, lo, c) <= 0 or v < 0:
            raise HyperliquidError("a candle has a non-positive price or negative volume")
        if h < max(o, c, lo) or lo > min(o, c, h):
            raise HyperliquidError("a candle's high and low do not contain its open and close")
        out[t] = Candle(t, o, h, lo, c, v, int(_num(row, "n")))
    return [out[t] for t in sorted(out)]


def fetch_candles(post: Poster, coin: str, start_ms: int, end_ms: int) -> list[Candle]:
    """Every 1-minute candle the API still has between ``start_ms`` and ``end_ms``.

    One request returns at most ``MAX_CANDLES``; the loop moves on from the last candle seen, so
    a longer range is read in pages. It stops as soon as a page brings nothing new.
    """
    found: dict[int, Candle] = {}
    start = start_ms
    for _ in range(10):
        page = parse_candles(post(INFO_URL, candle_request(coin, start, end_ms)), coin)
        new = [c for c in page if c.t not in found]
        if not new:
            break
        found.update((c.t, c) for c in new)
        last = max(c.t for c in new)
        if last + INTERVAL_MS > end_ms or len(page) < MAX_CANDLES:
            break
        start = last + INTERVAL_MS
    return [found[t] for t in sorted(found)]
