"""The hunch page's answers are the engine's own, and never disagree with a lookup page."""

from dataclasses import replace
from pathlib import Path

import pytest

from spillover.data import MarketData, load_market_data
from spillover.eventstudy import run_backtest
from spillover.lookup import look_up_all
from spillover.models import load_claim
from spillover.previews import AGAINST_MARKET, PreviewResult, preview_all
from spillover.site_export import Lookup, Preview, build_lookups, build_previews

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def data() -> MarketData:
    return load_market_data(ROOT / "fixtures" / "synthetic")


@pytest.fixture(scope="module")
def results(data: MarketData) -> list[PreviewResult]:
    return preview_all(data, data.as_of)


@pytest.fixture(scope="module")
def lookups(data: MarketData) -> list[Lookup]:
    return build_lookups(look_up_all(data, data.as_of), [])


@pytest.fixture(scope="module")
def shown(results: list[PreviewResult], lookups: list[Lookup]) -> list[Preview]:
    return build_previews(results, lookups)


def test_a_preview_and_a_claim_that_ask_the_same_thing_show_the_same_numbers(
    data: MarketData, results: list[PreviewResult]
) -> None:
    claim = load_claim(ROOT / "claims" / "clm_fomc_nasdaq_beyond_spx_v2.yaml")
    theirs = run_backtest(claim, data)
    ours = next(
        r.backtest
        for r in results
        if (r.event_type, r.symbol, r.end_offset, r.measure, r.baseline)
        == ("FOMC_DECISION", "NASDAQ", 1, "abs_excess_return", "factor_only")
    )
    assert ours.events == theirs.events
    assert (ours.mean, ours.ci_lo, ours.ci_hi) == (theirs.mean, theirs.ci_lo, theirs.ci_hi)


def test_a_question_a_lookup_page_also_answers_gets_the_same_answer(
    shown: list[Preview], lookups: list[Lookup]
) -> None:
    same = {"bigger": "above", "smaller": "below", "too_close": "too_close", "too_few": "too_few"}
    for page in lookups:
        p = next(
            x
            for x in shown
            if (x.event_type, x.symbol, x.end_offset, x.measure, x.baseline)
            == (page.event_type, page.symbol, 1, "abs_excess_return", "constant_mean")
        )
        assert (p.n_counted, p.n_over, p.mean) == (page.n_counted, page.n_bigger, page.mean)
        assert (p.verdict, p.q_value, p.checked) == (same[page.verdict], page.q_value, len(lookups))


def test_every_other_answer_allows_for_all_the_questions_asked(shown: list[Preview]) -> None:
    for p in shown:
        if p.n_counted < 8:
            assert (p.verdict, p.q_value) == ("too_few", None)
            continue
        assert p.ci_lo is not None and p.ci_hi is not None and p.q_value is not None
        assert p.q_value >= p.p_value
        clear = p.q_value < 0.05 and (p.ci_lo > 0 or p.ci_hi < 0)
        assert (p.verdict in ("above", "below")) == clear


def test_counts_and_marks_line_up(shown: list[Preview]) -> None:
    for p in shown:
        assert len(p.levels) == p.n_counted
        assert sum(v > 0.5 for v in p.levels) == p.n_over
        assert all(0 <= v <= 1 for v in p.levels)
        # Never a count without what ordinary days would give.
        assert p.n_counted == 0 or (p.typical is not None and 0 < p.typical < 1)


def test_up_is_counted_as_the_lookup_page_counts_it(data: MarketData, shown: list[Preview]) -> None:
    for page in look_up_all(data, data.as_of):
        p = next(
            x
            for x in shown
            if (x.event_type, x.symbol, x.end_offset, x.measure, x.baseline)
            == (page.event_type, page.symbol, 1, "abnormal_return", "constant_mean")
        )
        assert (p.n_over, p.typical) == (page.n_up, page.ordinary_up)


def test_nothing_can_be_told_from_a_month_that_always_holds_other_reports(
    shown: list[Preview],
) -> None:
    month = [p for p in shown if p.end_offset == 20 and p.event_type != "MEGA_TECH_IPO"]
    assert month and all((p.n_counted, p.verdict) == (0, "too_few") for p in month)


def test_only_groups_of_stocks_are_compared_with_the_wider_market(shown: list[Preview]) -> None:
    assert {p.symbol for p in shown if p.baseline == "factor_only"} == {"NASDAQ"}
    assert {"SPX", "USD", "USDJPY"}.isdisjoint(AGAINST_MARKET)


def test_an_industry_is_answered_here_and_leaves_the_lookup_pages_alone(
    data: MarketData, lookups: list[Lookup]
) -> None:
    # The demo data has no industries, so the Nasdaq's returns stand in for one.
    chips = replace(data, returns={**data.returns, "SOX": data.series("NASDAQ")})
    pages = build_lookups(look_up_all(chips, chips.as_of), [])
    assert pages == lookups

    shown = build_previews(preview_all(chips, chips.as_of), pages)
    theirs = [p for p in shown if p.symbol == "NASDAQ"]
    ours = [p for p in shown if p.symbol == "SOX"]
    assert len(ours) == len(theirs) > 0
    assert {p.baseline for p in ours} == {"constant_mean", "factor_only"}
    for a, b in zip(ours, theirs, strict=True):
        assert (a.n_counted, a.n_over, a.mean) == (b.n_counted, b.n_over, b.mean)
    assert max(p.checked for p in ours) == sum(p.n_counted >= 8 for p in shown)
