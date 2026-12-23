"""The simple score and the chance of a clear answer: advice beside the test, never part of it."""

from datetime import date, timedelta

import numpy as np
import pytest

from spillover.clear_chance import (
    MIN_HISTORY,
    ClearChance,
    chance_of_clear,
    clear_chance,
    in_words,
    yearly_rate,
)
from spillover.eventstudy import mean_test
from spillover.simple_score import MAX_LUCK, cut_offs, luck_of_at_least, result


def test_the_cut_offs_for_eight_events_are_the_published_ones() -> None:
    c = cut_offs(8)
    assert (c.called_it, c.busted) == (6, 2)
    assert c.luck == pytest.approx(37 / 256)
    assert [result(h, 8) for h in range(9)] == (
        ["busted"] * 3 + ["too_close"] * 3 + ["called_it"] * 3
    )


@pytest.mark.parametrize("n", range(3, 201))
def test_luck_reaches_each_end_at_most_15_percent_of_the_time(n: int) -> None:
    c = cut_offs(n)
    assert c.luck <= MAX_LUCK < luck_of_at_least(c.called_it - 1, n), "the widest such end"
    assert c.busted == n - c.called_it < c.called_it, "the same distance from the middle"


def test_an_impossible_score_is_refused() -> None:
    with pytest.raises(ValueError):
        result(9, 8)


def spread(mean: float, n: int = 60) -> tuple[list[float], list[date]]:
    x = np.random.default_rng(1).normal(mean, 1.0, n)
    return [float(v) for v in x], [date(2015, 1, 1) + timedelta(days=60 * i) for i in range(n)]


def test_the_chance_uses_the_engines_own_test() -> None:
    values, _ = spread(0.8)
    x = np.array(values)
    rng = np.random.default_rng(99)
    clear = 0
    for _i in range(1500):
        clear += mean_test(rng.choice(x, 8)).lo > 0
    assert chance_of_clear(x, 1, 8) == pytest.approx(clear / 1500, abs=0.04)


def test_more_events_and_a_stronger_pattern_give_a_better_chance() -> None:
    weak, strong = np.array(spread(0.2)[0]), np.array(spread(1.5)[0])
    assert chance_of_clear(weak, 1, 8) < chance_of_clear(weak, 1, 100)
    assert chance_of_clear(weak, 1, 8) < chance_of_clear(strong, 1, 8)
    assert chance_of_clear(-strong, -1, 8) == chance_of_clear(strong, 1, 8), "falls count as rises"
    assert chance_of_clear(strong, 1, 8) == chance_of_clear(strong, 1, 8), "the same every time"


def test_too_little_history_gives_no_estimate() -> None:
    values, dates = spread(1.0, MIN_HISTORY - 1)
    assert clear_chance(values, dates, 1, 8) is None
    assert yearly_rate([date(2020, 1, 1)]) is None


def test_the_words_match_the_numbers() -> None:
    def said(chance: float, good: int | None, per_year: float | None, ok: bool = True) -> str:
        return in_words(ClearChance(50, 8, chance, ok, good, per_year))

    assert said(0.083, 130, 8.0) == (
        "Even if the past pattern is real, 8 events would show it only about 1 time in 12. "
        "About 130 events would show it 8 times in 10, about 16 years at the past pace."
    )
    assert "about 7 times in 10" in said(0.71, 12, None)
    assert said(0.9, 8, 8.0).endswith("about 9 times in 10."), "no advice when the chance is good"
    assert "Even 200 events would not be enough" in said(0.01, None, 8.0)
    assert "points the other way" in said(0.0, None, 8.0, ok=False)
