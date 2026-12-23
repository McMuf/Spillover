"""Simulation for the rules 0.3 proposal, part 1 (docs/proposals/rules-0.3.md).

Question: if random dates stop being left out of the control test's own "normal days", does the
test still call pure chance significant about 5% of the time, and does it ever finish?

Every market here is made up and nothing ever happens on a random date, so each significant result
is a false alarm. Fed, CPI and jobs days are twice as volatile, and calm and wild spells alternate.
Dates are drawn by the project's own ``month_draw``; clean days, event selection and the test are
the engine's own functions. The only difference between the two rules is which days are left out.

Run from the repository root: ``uv run python docs/proposals/rules_0_3_control.py``
"""

from __future__ import annotations

import sys
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl

from spillover.data import MarketData
from spillover.eventstudy import (
    EST_GAP,
    EST_LEN,
    collapse_overlaps,
    compute_stat,
    contaminated_days,
    estimation_days,
    has_history,
    mean_test,
)
from spillover.placebo_events import PLACEBO_TYPE, month_draw

TRIALS = 5_000
WORKERS = 4
YEARS = range(2020, 2026)  # the first months only supply history
NEED = 8  # events the control claim needs
END = 1  # the window is day 0 and the next trading day
FED_MONTHS = (1, 3, 5, 6, 7, 9, 10, 12)
RULES = {"0.2 (today)": PLACEBO_TYPE, "0.3 (proposed)": "NO_OWN_TYPE"}


def weekday_on_or_after(d: date, weekday: int) -> date:
    return d + timedelta((weekday - d.weekday()) % 7)


FIRST = date(YEARS[0], 1, 1)
DAYS = [
    d
    for i in range((date(YEARS[-1], 12, 31) - FIRST).days + 1)
    if (d := FIRST + timedelta(i)).weekday() < 5
]
MONTHS = [(y, m) for y in YEARS for m in range(1, 13)]
NEWS = sorted(
    [weekday_on_or_after(date(y, m, 1), 4) for y, m in MONTHS]  # jobs: first Friday
    + [weekday_on_or_after(date(y, m, 10), 2) for y, m in MONTHS]  # CPI: a mid-month Wednesday
    + [weekday_on_or_after(date(y, m, 15), 2) for y, m in MONTHS if m in FED_MONTHS]
)


def events(news: list[date], random_dates: list[date]) -> pl.DataFrame:
    rows = [("NEWS", d, True) for d in news] + [(PLACEBO_TYPE, d, False) for d in random_dates]
    return pl.DataFrame(rows, schema=["event_type", "date", "scheduled"], orient="row")


def made_up_market(rng: np.random.Generator, news: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Market and index returns: fat tails, volatility that drifts, and wilder news days."""
    n = len(DAYS)
    log_vol = np.zeros(n)
    for i, shock in enumerate(rng.normal(0, 0.1, n - 1), start=1):
        log_vol[i] = 0.97 * log_vol[i - 1] + shock
    vol = np.exp(log_vol) * np.where(news, 2.0, 1.0)
    market = 0.006 * vol * rng.standard_t(3, n)
    return market, 1.1 * market + 0.003 * vol * rng.standard_t(3, n)


def trial(seed: int) -> dict[str, tuple[list[int], int | None, float, float]]:
    """Per rule: clean days per date, months to the 8th event, p-values on the move and its size."""
    rng = np.random.default_rng(seed)
    dates = [d for y, m in MONTHS for d in month_draw(y, m, 4, seed=f"simulation-{seed}")]
    data = MarketData(Path("."), True, DAYS, {}, events(NEWS, dates))
    where = {d: i for i, d in enumerate(DAYS)}
    news = np.zeros(len(DAYS), dtype=bool)
    news[[where[d] for d in NEWS]] = True
    market, index = made_up_market(rng, news)

    out: dict[str, tuple[list[int], int | None, float, float]] = {}
    for rule, own_type in RULES.items():
        drop = contaminated_days(data, own_type, END)
        full = [i for d in dates if (i := where[d]) >= EST_GAP + EST_LEN and i + END < len(DAYS)]
        clean = [len(estimation_days(i, drop)) for i in full]
        usable = [
            i
            for i in full
            if has_history(len(DAYS), i, END, drop) and not news[i : i + END + 1].any()
        ]
        kept = collapse_overlaps(usable, END + 1)[:NEED]
        if len(kept) < NEED:
            out[rule] = (clean, None, float("nan"), float("nan"))
            continue
        move = [
            compute_stat(index, market, i, END, "factor_only", "abnormal_return", drop)[1]
            for i in kept
        ]
        size = [
            compute_stat(index, None, i, END, "constant_mean", "abs_excess_return", drop)[1]
            for i in kept
        ]
        months = round((kept[-1] - full[0]) / 21) + 1
        out[rule] = (
            clean,
            months,
            mean_test(np.array(move)).p_value,
            mean_test(np.array(size)).p_value,
        )
    return out


def spaced(job: tuple[int, int]) -> tuple[float, float]:
    """P-values on the move and on its size for 8 events ``gap`` trading days apart, no news."""
    seed, gap = job
    n = len(DAYS)
    _, index = made_up_market(np.random.default_rng(seed), np.zeros(n, dtype=bool))
    start = n - 5 - gap * NEED
    moves, sizes = (
        [
            compute_stat(index, None, start + gap * k, END, "constant_mean", measure)[1]
            for k in range(NEED)
        ]
        for measure in ("abnormal_return", "abs_excess_return")
    )
    return mean_test(np.array(moves)).p_value, mean_test(np.array(sizes)).p_value


def main(trials: int) -> None:
    with ProcessPoolExecutor(WORKERS) as pool:
        results = list(pool.map(trial, range(trials), chunksize=50))
        spacing = {
            gap: np.array(list(pool.map(spaced, [(s, gap) for s in range(trials)], chunksize=50)))
            for gap in (5, 21, 32)
        }
    print(f"{trials:,} made-up markets, 4 random dates a month")
    for rule in RULES:
        rows = [r[rule] for r in results]
        clean = np.concatenate([r[0] for r in rows])
        done = [r for r in rows if r[1] is not None]
        print(f"\nRules {rule}")
        print(f"  dates with at least 60 clean days   {np.mean(clean >= 60):.1%}")
        print(f"  median clean days                   {np.median(clean):.0f}")
        for months in (6, 12, 60):
            share = sum(r[1] <= months for r in done) / trials
            print(f"  8 events within {months:>2} months          {share:.1%}")
        if done:
            for name, col in (("the move (this claim)", 2), ("the size of the move", 3)):
                p = np.array([r[col] for r in done])
                rate = float(np.mean(p < 0.05))
                err = 1.96 * np.sqrt(rate * (1 - rate) / len(p))
                print(f"  false alarms, {name:<21} {rate:.1%} +/- {err:.1%}  ({len(p):,} finished)")

    print("\nFalse alarms by spacing (8 events, no news days, same under both rules)")
    for gap, p in spacing.items():
        move, size = (p < 0.05).mean(axis=0)
        print(
            f"  every {gap:>2} trading days   the move {move:.1%}   the size of the move {size:.1%}"
        )


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else TRIALS)
