"""Simulation for the grouped-claims proposal (docs/proposals/grouped-claims.md).

Question: when one claim covers a list of companies, how should results from the same day be counted
so that pure chance looks significant only about 5% of the time?

Every market here is made up and nothing ever happens on a report date, so each significant result
is a false alarm. Twenty companies in one industry report every quarter, bunched into a few weeks,
as real ones do. The wider market's move is removed first, by the same fit as the engine's
``factor_only`` baseline. What is left still moves together, because the companies share an
industry, and calm and wild spells hit all of them at once.

Three things are tested: the move; its size, ranked against the company's own ordinary days as in
rules 0.2; and that size rank minus the average size rank, over the same days, of the companies on
the list that did not report then.

Run from the repository root: ``uv run python docs/proposals/grouped_claims.py``
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from itertools import groupby

import numpy as np
from scipy import stats

from spillover.eventstudy import (
    EST_GAP,
    EST_LEN,
    FloatArray,
    compute_stat,
    estimation_days,
    mean_test,
)

TRIALS = 3_000
WORKERS = 4
COMPANIES = 20
QUARTER = 63  # trading days
QUARTERS = 9  # of reports, after the first months, which only supply history
END = 1  # the window is day 0 and the next trading day
SHARED = {"none": 0.0, "realistic": 0.25, "strong": 0.5}  # same-day correlation after the market
NEEDS = (8, 12, 20, 30)
TESTS = ("the move", "its size", "its size against the others")
MIN_QUIET = 5  # companies on the list that did not report around that day

Events = list[tuple[int, float]]  # (day, tested value), in date order


def each_date(events: Events) -> list[FloatArray]:
    """Every report date is one group."""
    return [np.array([v for _, v in g]) for _, g in groupby(events, key=lambda e: e[0])]


def spaced_dates(events: Events) -> list[FloatArray]:
    """The same, but a date whose window overlaps the last counted one is left out."""
    out: list[FloatArray] = []
    free = -1
    for day, g in groupby(events, key=lambda e: e[0]):
        if day >= free:
            out.append(np.array([v for _, v in g]))
            free = day + END + 1
    return out


def every_event(groups: list[FloatArray]) -> float:
    return mean_test(np.concatenate(groups)).p_value


def date_averages(groups: list[FloatArray]) -> float:
    return mean_test(np.array([g.mean() for g in groups])).p_value


def cluster_robust(groups: list[FloatArray]) -> float:
    """The usual small-sample version (CR1), with one degree of freedom less than the groups."""
    x, n = np.concatenate(groups), len(groups)
    m = x.mean()
    spread = sum(float((g - m).sum()) ** 2 for g in groups)
    se = float(np.sqrt(n / (n - 1) * spread)) / len(x)
    return float(2 * stats.t.sf(abs(m) / se, n - 1))


GROUPINGS: dict[str, Callable[[Events], list[FloatArray]]] = {
    "every report date": each_date,
    "dates that do not overlap": spaced_dates,
}
METHODS: dict[str, Callable[[list[FloatArray]], float]] = {
    "each event counted alone": every_event,
    "average by date first": date_averages,
    "cluster-robust interval": cluster_robust,
}


def made_up_market(
    rng: np.random.Generator, shared: float, effect: float
) -> tuple[FloatArray, FloatArray, list[tuple[int, int]]]:
    """Market returns, company returns and (day, company) reports, bunched into seasons."""
    first = EST_GAP + EST_LEN + 5
    n = first + QUARTER * QUARTERS + 10
    log_vol = np.zeros(n)
    for i, shock in enumerate(rng.normal(0, 0.1, n - 1), start=1):
        log_vol[i] = 0.97 * log_vol[i - 1] + shock
    vol = np.exp(log_vol)
    market = 0.006 * vol * rng.standard_t(3, n)
    industry = rng.standard_t(3, n)
    own = rng.standard_t(3, (COMPANIES, n))
    usual_day = np.clip(rng.normal(18, 6, COMPANIES), 0, 45)
    reports = sorted(
        (first + QUARTER * q + int(np.clip(round(usual_day[c] + rng.normal(0, 2)), 0, 50)), c)
        for q in range(QUARTERS)
        for c in range(COMPANIES)
    )
    for day, c in reports:
        own[c, day] *= effect
    rest = np.sqrt(shared) * industry + np.sqrt(1 - shared) * own
    beta = rng.uniform(0.7, 1.4, (COMPANIES, 1))
    return market, beta * market + 0.012 * vol * rest, reports


def tested_values(
    market: FloatArray, company: FloatArray, day: int
) -> tuple[FloatArray, FloatArray]:
    """For every company at once: the move and its size rank, as ``compute_stat`` defines them."""
    est = estimation_days(day, None)
    m = market[est] - market[est].mean()
    level = company[:, est].mean(axis=1, keepdims=True)
    beta = ((company[:, est] - level) @ m / (m @ m))[:, None]
    alpha = level - beta * market[est].mean()
    rest = company - alpha - beta * market
    size = END + 1
    move = rest[:, day : day + size].sum(axis=1)
    usual = np.lib.stride_tricks.sliding_window_view(rest[:, est], size, axis=1).sum(axis=2)
    return move, (np.abs(usual) < np.abs(move)[:, None]).mean(axis=1) - 0.5


def check_against_the_engine() -> None:
    """The fast version above must give the engine's own numbers."""
    market, company, reports = made_up_market(np.random.default_rng(0), 0.25, 1.0)
    for day, c in reports[::7]:
        ours = tested_values(market, company, day)
        for value, measure in zip(ours, ("abnormal_return", "abs_excess_return"), strict=True):
            engine = compute_stat(company[c], market, day, END, "factor_only", measure)[1]
            assert abs(engine - value[c]) < 1e-9, (day, c, measure)


def trial(job: tuple[int, float, float]) -> dict[tuple[str, str, str, int], float]:
    seed, shared, effect = job
    market, company, reports = made_up_market(np.random.default_rng(seed), shared, effect)
    lists: dict[str, Events] = {t: [] for t in TESTS}
    for day, g in groupby(reports, key=lambda r: r[0]):
        reporting = [c for _, c in g]
        busy = {c for d, c in reports if abs(d - day) <= END}
        quiet = [c for c in range(COMPANIES) if c not in busy]
        move, size = tested_values(market, company, day)
        for c in reporting:
            lists["the move"].append((day, float(move[c])))
            lists["its size"].append((day, float(size[c])))
            if len(quiet) >= MIN_QUIET:
                gap = float(size[c] - size[quiet].mean())
                lists["its size against the others"].append((day, gap))
    out = {}
    for test, events in lists.items():
        for grouping, split in GROUPINGS.items():
            groups = split(events)
            assert len(groups) >= max(NEEDS)
            for need in NEEDS:
                for method, p_value in METHODS.items():
                    out[test, grouping, method, need] = p_value(groups[:need])
    return out


def main(trials: int) -> None:
    check_against_the_engine()
    runs = [(f"FALSE ALARMS, same-day link: {k}", s, 1.0) for k, s in SHARED.items()]
    runs += [
        (f"CHANCE OF A CLEAR ANSWER, own moves {x:.0f} times as big on report days", 0.25, x)
        for x in (2.0, 3.0)
    ]
    seasons = [made_up_market(np.random.default_rng(i), 0.25, 1.0)[2] for i in range(200)]
    kept = [len(spaced_dates([(d, 0.0) for d, _ in r])) / QUARTERS for r in seasons]
    print(f"{COMPANIES} companies give {np.mean(kept):.1f} dates a quarter that do not overlap")
    with ProcessPoolExecutor(WORKERS) as pool:
        for title, shared, effect in runs:
            rows = list(pool.map(trial, [(s, shared, effect) for s in range(trials)], chunksize=25))
            print(f"\n{title}")
            for test in TESTS if effect == 1 else TESTS[1:]:
                print(f"  {test:<54}" + "".join(f"{n:>4} dates" for n in NEEDS))
                for grouping in GROUPINGS:
                    for method in METHODS:
                        rates = [
                            np.mean([r[test, grouping, method, n] < 0.05 for r in rows])
                            for n in NEEDS
                        ]
                        print(
                            f"    {grouping + ', ' + method:<52}"
                            + "".join(f"{r:>10.1%}" for r in rates)
                        )


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else TRIALS)
