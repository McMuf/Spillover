"""How likely is a claim to reach a clear answer, if the pattern in its history is real?

A claim that asks for 8 events can be right and still end as "not proven": the strict test needs
the whole 95% range on one side, and 8 events rarely narrow it that far. This estimates the chance
before anyone waits years to find out. It is advice only. It never changes a claim, its minimum or
its grade.

Method: draw the number of events the claim asks for from its own past events, at random and with
repeats, run the engine's own test on them, and count how often the range is clear of a normal day
in the stated direction. The past average is taken as the true one, which flatters patterns that
were noticed because they looked strong, so the real chance is usually a little lower. The
adjustment across claims is not included and lowers it a little more.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

import numpy as np
from scipy import stats as scipy_stats

from spillover.eventstudy import LEVEL, BacktestReport, FloatArray

MIN_HISTORY = 20  # with fewer past events the estimate would be mostly noise
GOOD_CHANCE = 0.8
# Sample sizes to try, fine where people choose and coarse where nobody would wait.
LADDER = (8, 10, 12, 16, 20, 25, 30, 40, 50, 65, 80, 100, 130, 160, 200)
DRAWS = 10_000


@dataclass(frozen=True)
class ClearChance:
    n_history: int
    events: int  # how many events the claim asks for
    chance: float
    points_as_claimed: bool  # whether the past average is on the stated side at all
    events_for_good: int | None  # the first size on the ladder with a good chance; None: over 200
    per_year: float | None  # how many usable events a year has brought


def chance_of_clear(values: FloatArray, sign: int, events: int) -> float:
    """Share of random samples of ``events`` past values that are clear in the stated direction."""
    rng = np.random.default_rng(events)  # the same answer every time
    x = rng.choice(values * sign, size=(DRAWS, events))
    mean = x.mean(axis=1)
    se = x.std(axis=1, ddof=1) / np.sqrt(events)
    t_crit = float(scipy_stats.t.ppf(0.5 + LEVEL / 2.0, events - 1))
    return float(np.mean(mean - t_crit * se > 0))


def yearly_rate(dates: Sequence[date]) -> float | None:
    if len(dates) < 2:
        return None
    years = (max(dates) - min(dates)).days / 365.25
    return (len(dates) - 1) / years if years > 0 else None


def clear_chance(
    values: Sequence[float], dates: Sequence[date], sign: int, events: int
) -> ClearChance | None:
    """None when there is too little history to say."""
    if len(values) < MIN_HISTORY:
        return None
    x = np.array(values, dtype=np.float64)
    good = next((n for n in LADDER if chance_of_clear(x, sign, n) >= GOOD_CHANCE), None)
    return ClearChance(
        n_history=len(values),
        events=events,
        chance=chance_of_clear(x, sign, events),
        points_as_claimed=bool(x.mean() * sign > 0),
        events_for_good=good,
        per_year=yearly_rate(dates),
    )


def report_chance(r: BacktestReport) -> ClearChance | None:
    """The estimate for one claim's backtest."""
    sign = 1 if r.expected_sign == "positive" else -1
    return clear_chance(
        [e.value for e in r.events], [e.event_date for e in r.events], sign, r.min_events
    )


def chance_ladder(r: BacktestReport) -> list[tuple[int, float]]:
    """The chance for each sample size, for someone choosing how many events to ask for."""
    if len(r.events) < MIN_HISTORY:
        return []
    x = np.array([e.value for e in r.events], dtype=np.float64)
    sign = 1 if r.expected_sign == "positive" else -1
    return [(n, chance_of_clear(x, sign, n)) for n in LADDER]


def in_words(c: ClearChance) -> str:
    """One plain sentence, for reports and pull-request comments."""
    if not c.points_as_claimed:
        return "The past average points the other way, so this claim is unlikely to find support."
    odds = (
        "almost never"
        if c.chance < 0.02
        else f"only about 1 time in {round(1 / c.chance)}"
        if c.chance < 0.45
        else f"about {round(c.chance * 10)} times in 10"
        if c.chance < 0.95
        else "almost every time"
    )
    line = f"Even if the past pattern is real, {c.events} events would show it {odds}."
    if c.chance >= GOOD_CHANCE:
        return line
    if c.events_for_good is None:
        return f"{line} Even 200 events would not be enough for 8 times in 10."
    wait = ""
    if c.per_year:
        years = max(1, round(c.events_for_good / c.per_year))
        wait = f", about {years} {'year' if years == 1 else 'years'} at the past pace"
    return f"{line} About {c.events_for_good} events would show it 8 times in 10{wait}."
