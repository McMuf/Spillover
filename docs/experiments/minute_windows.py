"""Experiment: would a 30 or 60 minute window need fewer events than the two-day window?

Fed decisions, CPI and jobs reports since 2018, on Bitcoin and Ether, because their minute prices
are free and they trade at every hour. The question is about "bigger move" claims. Each release's
move is ranked among ordinary weekdays: for a short window, the same minutes of the New York clock
on those days; for two days, the day itself and the next weekday, leaving out weekends, when these
coins trade but are quiet. The ordinary days follow the engine's rule (120 of them, ending 10 before
the event, none within reach of a scheduled release). The interval and the chance of a clear answer
are the engine's own functions.

Nothing here feeds the engine, the site or any claim.

Data: monthly 1-minute files from data.binance.vision (about 430 MB), kept out of the repository.
Run: ``uv run python docs/experiments/minute_windows.py FOLDER_WITH_ZIPS SITE_JSON``
"""

from __future__ import annotations

import json
import sys
import zipfile
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import polars as pl

from spillover.clear_chance import GOOD_CHANCE, LADDER, chance_of_clear
from spillover.eventstudy import EST_GAP, EST_LEN, MIN_EST_DAYS, mean_test

NEW_YORK = ZoneInfo("America/New_York")
START = datetime(2018, 1, 1, tzinfo=UTC)
RELEASES = {
    "FOMC_DECISION": ("Fed decision", time(14, 0)),
    "CPI_RELEASE": ("CPI report", time(8, 30)),
    "JOBS_REPORT": ("Jobs report", time(8, 30)),
}
WINDOWS = {"30 minutes": 30, "60 minutes": 60, "2 days": None}


def load(folder: Path, coin: str) -> np.ndarray:
    """Closing price of every minute since START; a missing minute keeps the last price."""
    parts = []
    for f in sorted(folder.glob(f"{coin}-1m-*.zip")):
        with zipfile.ZipFile(f) as z:
            raw = z.read(z.namelist()[0])
        d = pl.read_csv(raw, has_header=raw[:4] == b"open", columns=[0, 4])
        d.columns = ["t", "p"]
        parts.append(d.select(pl.col("t").cast(pl.Int64), pl.col("p").cast(pl.Float64)))
    d = pl.concat(parts)
    t = d["t"].to_numpy()
    seconds = np.where(t > 10**14, t // 10**6, t // 10**3)  # microseconds since 2025
    at = (seconds - int(START.timestamp())) // 60
    out = np.full(int(at.max()) + 1, np.nan)
    out[at] = d["p"].to_numpy()
    return pl.Series(out).fill_nan(None).fill_null(strategy="forward").to_numpy()


def next_weekday(d: date) -> date:
    return d + timedelta(3 if d.weekday() == 4 else 1)


def change(p: np.ndarray, start: datetime, end: datetime) -> float:
    """Log return from the last price known at ``start`` to the last one known at ``end``."""
    # The bar at minute i closes at i + 1, so the last price known at a time is one bar earlier.
    i, j = (int((x - START).total_seconds() // 60) - 1 for x in (start, end))
    return float(np.log(p[j] / p[i])) if i >= 0 and j < len(p) else float("nan")


def move(p: np.ndarray, d: date, clock: time, minutes: int | None) -> float:
    """Size of the move after the release, or over day 0 and the next weekday."""
    if minutes is not None:
        start = datetime.combine(d, clock, NEW_YORK)
        return abs(change(p, start, start + timedelta(minutes=minutes)))
    opens = [datetime.combine(x, time(0), UTC) for x in (d, next_weekday(d))]
    return abs(sum(change(p, t, t + timedelta(days=1)) for t in opens))


def ranks(
    p: np.ndarray,
    days: list[date],
    calendar: dict[date, set[str]],
    clock: time,
    minutes: int | None,
) -> dict[date, float]:
    """For each day: the share of its ordinary days that moved less, minus one half."""
    weekdays = [START.date() + timedelta(i) for i in range(len(p) // 1440)]
    weekdays = [d for d in weekdays if d.weekday() < 5]
    where = {d: i for i, d in enumerate(weekdays)}
    size = [move(p, d, clock, minutes) for d in weekdays]

    def near_news(d: date) -> bool:
        return d in calendar or (minutes is None and next_weekday(d) in calendar)

    plain = [not near_news(d) for d in weekdays]
    out = {}
    for d in days:
        i = where.get(d)
        if i is None or i < EST_GAP + EST_LEN or np.isnan(size[i]):
            continue
        span = range(i - EST_GAP - EST_LEN, i - EST_GAP)
        usual = [size[k] for k in span if plain[k] and not np.isnan(size[k])]
        if len(usual) >= MIN_EST_DAYS:
            out[d] = float(np.mean(np.array(usual) < size[i])) - 0.5
    return out


def shares_window(d: date, kind: str, calendar: dict[date, set[str]], two_days: bool) -> bool:
    """Another release in the window: either day for two days, the same minute if short."""
    if two_days:
        return bool((calendar[d] | calendar.get(next_weekday(d), set())) - {kind})
    return any(RELEASES[k][1] == RELEASES[kind][1] for k in calendar[d] - {kind})


def false_alarms(ordinary: np.ndarray) -> float:
    """How often 8 ordinary days picked at random look clear, either way. Should be near 5%."""
    rng = np.random.default_rng(0)
    return float(np.mean([mean_test(rng.choice(ordinary, 8)).p_value < 0.05 for _ in range(4000)]))


def main(folder: Path, site: Path) -> None:
    calendar: dict[date, set[str]] = {}
    for e in json.loads(site.read_text())["events"]:
        if e["event_type"] in RELEASES and e["scheduled"]:
            calendar.setdefault(date.fromisoformat(e["date"]), set()).add(e["event_type"])
    for coin in ("BTCUSDT", "ETHUSDT"):
        p = load(folder, coin)
        last = (START + timedelta(minutes=len(p))).date()
        print(f"\n{coin}, {START.date()} to {last}")
        print("  release       window      events  avg rank  95% range   8 events  needed for 80%")
        for kind, (name, clock) in RELEASES.items():
            for label, minutes in WINDOWS.items():
                days = sorted(
                    d
                    for d, kinds in calendar.items()
                    if kind in kinds and not shares_window(d, kind, calendar, minutes is None)
                )
                x = np.array(list(ranks(p, days, calendar, clock, minutes).values()))
                t = mean_test(x)
                good = next((n for n in LADDER if chance_of_clear(x, 1, n) >= GOOD_CHANCE), None)
                print(
                    f"  {name:<13} {label:<11} {len(x):>5}  {t.mean + 0.5:>7.0%}"
                    f"   {t.lo + 0.5:.0%} to {t.hi + 0.5:.0%}  {chance_of_clear(x, 1, 8):>7.0%}"
                    f"   {good or 'over 200'}"
                )
        weekdays = [START.date() + timedelta(i) for i in range(len(p) // 1440)]
        plain = [d for d in weekdays if d.weekday() < 5 and d not in calendar]
        for label, minutes in WINDOWS.items():
            x = np.array(list(ranks(p, plain, calendar, time(8, 30), minutes).values()))
            print(
                f"  ordinary days, {label:<11} avg rank {x.mean() + 0.5:.1%}, "
                f"false alarms {false_alarms(x):.1%}"
            )


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
