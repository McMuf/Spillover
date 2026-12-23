"""The lookup pages describe history with the engine's own numbers, and count nothing twice."""

from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pytest

from spillover.data import MarketData, load_market_data
from spillover.eventstudy import fdr_adjust, run_backtest
from spillover.lookup import MARKETS, REPORTS, look_up, look_up_all
from spillover.models import load_claim
from spillover.site_export import build_lookups

ROOT = Path(__file__).resolve().parents[2]
FED, SPX = REPORTS[0], MARKETS[0]


@pytest.fixture(scope="module")
def data() -> MarketData:
    return load_market_data(ROOT / "fixtures" / "synthetic")


def test_a_lookup_and_a_claim_about_the_same_pairing_show_the_same_numbers(
    data: MarketData,
) -> None:
    claim = load_claim(ROOT / "claims" / "clm_fomc_abs_move_spx_v2.yaml")
    theirs = run_backtest(claim, data)
    ours = look_up(FED, SPX, data, data.as_of).backtest
    assert (ours.n_effective, ours.mean, ours.ci_lo, ours.ci_hi, ours.p_value) == (
        theirs.n_effective,
        theirs.mean,
        theirs.ci_lo,
        theirs.ci_hi,
        theirs.p_value,
    )


def test_counts_add_up_and_shared_days_are_shown_but_not_counted(data: MarketData) -> None:
    for r in look_up_all(data, data.as_of):
        counted = [e for e in r.events if e.size_rank is not None]
        assert len(counted) == r.backtest.n_effective
        assert all(not e.shared_with for e in counted)
        assert all(e.shared_with for e in r.events if e.size_rank is None)
        assert r.n_bigger == sum((e.size_rank or 0) > 0.5 for e in counted)
        assert r.n_up == sum(e.move > 0 for e in counted)
        assert [e.event_date for e in r.events] == sorted(e.event_date for e in r.events)
        assert r.event_type not in {k for e in r.events for k in e.shared_with}


def test_the_move_is_the_return_over_the_report_day_and_the_next(data: MarketData) -> None:
    r = look_up(FED, SPX, data, data.as_of)
    own = data.restrict(["SPX"])
    e = r.events[-1]
    i = own.day_index(e.event_date)
    assert i is not None
    y = own.series("SPX")
    assert e.move == pytest.approx((1 + y[i]) * (1 + y[i + 1]) - 1)


def test_the_ordinary_rate_leaves_out_every_scheduled_report(data: MarketData) -> None:
    r = look_up(FED, SPX, data, data.as_of)
    own = data.restrict(["SPX"])
    assert 0 < r.n_ordinary < len(own.dates)
    assert r.ordinary_up is not None
    raw = own.series("SPX")
    everything = float(np.mean((1 + raw[:-1]) * (1 + raw[1:]) > 1))
    assert r.ordinary_up == pytest.approx(everything, abs=0.1)


def test_the_next_date_is_the_first_one_after_today(data: MarketData) -> None:
    dates = sorted(
        data.events.filter(data.events["event_type"] == "FOMC_DECISION")["date"].to_list()
    )
    before = dates[5] - timedelta(days=1)
    assert look_up(FED, SPX, data, before).next_date == dates[5]
    assert look_up(FED, SPX, data, dates[5]).next_date == dates[6]
    assert look_up(FED, SPX, data, date(2100, 1, 1)).next_date is None


def test_a_label_is_clear_only_if_it_survives_checking_every_pairing(data: MarketData) -> None:
    results = look_up_all(data, data.as_of)
    out = build_lookups(results, [])
    assert [x.q_value for x in out] == fdr_adjust([r.backtest.p_value for r in results])
    for x in out:
        assert x.ci_lo is not None and x.ci_hi is not None and x.q_value is not None
        if x.verdict == "bigger":
            assert x.ci_lo > 0 and x.q_value < 0.05
        elif x.verdict == "smaller":
            assert x.ci_hi < 0 and x.q_value < 0.05
        else:
            assert x.verdict == "too_close"
            assert (x.ci_lo <= 0 <= x.ci_hi) or x.q_value >= 0.05


def test_one_lucky_pairing_among_many_is_too_close(data: MarketData) -> None:
    base = look_up(FED, SPX, data, data.as_of)
    lucky = replace(base.backtest, mean=0.06, ci_lo=0.005, ci_hi=0.115, p_value=0.03)
    dull = replace(base.backtest, mean=0.0, ci_lo=-0.05, ci_hi=0.05, p_value=0.9)
    alone = build_lookups([replace(base, backtest=lucky)], [])
    assert alone[0].verdict == "bigger"
    crowd = [replace(base, backtest=lucky)] + [
        replace(base, market_page=f"m{i}", backtest=dull) for i in range(11)
    ]
    assert build_lookups(crowd, [])[0].verdict == "too_close"
    few = replace(base.backtest, n_effective=7)
    assert build_lookups([replace(base, backtest=few)], [])[0].verdict == "too_few"


def test_markets_without_prices_are_left_out(data: MarketData) -> None:
    symbols = {r.symbol for r in look_up_all(data, data.as_of)}
    assert symbols == {"SPX", "NASDAQ", "USD"}  # the demo data has no yen series
