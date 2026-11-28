"""Second-order links, outlet claims, AI analysts and the priced-in check."""

from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl
import pytest

from spillover.data import MarketData
from spillover.eventstudy import PRE_DAYS, matching_events, run_backtest
from spillover.ingest.outlets import from_outlet
from spillover.ingest.store import EVENT_SCHEMA
from spillover.models import ClaimError, load_claim
from spillover.relations import RelationError, load_relations, related_to, supporting

from .conftest import ROOT
from .test_models import write

HEADLINE_CLAIM: dict[str, Any] = {
    "id": "clm_cut_v1",
    "event_type": "GUIDANCE_CUT",
    "trigger_entities": ["ABC"],
    "instrument": {"venue": "us_equity", "symbol": "ABC"},
}


# --- the claim fields -------------------------------------------------------------------------


def test_a_second_order_claim_names_how_the_instrument_relates(tmp_path: Path) -> None:
    claim = load_claim(
        write(
            tmp_path,
            trigger_entities=["NVDA"],
            instrument={"venue": "us_equity", "symbol": "TSM"},
            relation="supplier",
        )
    )
    assert claim.relation == "supplier"


def test_a_relation_needs_an_instrument_other_than_the_trigger(tmp_path: Path) -> None:
    with pytest.raises(ClaimError, match="second-order"):
        load_claim(write(tmp_path, relation="competitor"))


def test_reported_by_takes_listed_outlets_and_headline_events_only(tmp_path: Path) -> None:
    ok = load_claim(write(tmp_path, **HEADLINE_CLAIM, reported_by=["reuters.com", "wsj.com"]))
    assert ok.reported_by == ["reuters.com", "wsj.com"]
    with pytest.raises(ClaimError, match="not on the outlet list"):
        load_claim(write(tmp_path, **HEADLINE_CLAIM, reported_by=["randomblog.example"]))
    with pytest.raises(ClaimError, match="comes from headlines"):
        load_claim(write(tmp_path, event_type="FOMC_DECISION", reported_by=["reuters.com"]))
    with pytest.raises(ClaimError, match="twice"):
        load_claim(write(tmp_path, **HEADLINE_CLAIM, reported_by=["ft.com", "ft.com"]))


def test_an_ai_analyst_is_named_next_to_the_person_who_submits(tmp_path: Path) -> None:
    claim = load_claim(
        write(
            tmp_path,
            analyst={"name": "chip-desk", "model": "claude-opus-5-5", "version": "2026.11"},
        )
    )
    assert claim.analyst is not None and claim.analyst.name == "chip-desk"
    assert claim.registered_by == "someone"
    with pytest.raises(ClaimError, match="analyst"):
        load_claim(write(tmp_path, analyst={"name": "Bad Name", "model": "m", "version": "1"}))


def test_outlet_links_match_the_outlet_and_its_subdomains_only() -> None:
    assert from_outlet("https://www.reuters.com/markets/x", ["reuters.com"])
    assert from_outlet("https://www.bbc.co.uk/news/a", ["bbc.com"])
    assert not from_outlet("https://notreuters.com/x", ["reuters.com"])
    assert not from_outlet("https://reuters.com.evil.example/x", ["reuters.com"])
    assert not from_outlet("not a url", ["reuters.com"])


# --- the reviewed relations list ----------------------------------------------------------------


def test_the_committed_relations_list_loads_and_cites_sources() -> None:
    links = load_relations(ROOT / "labels" / "relations.csv")
    assert links and all(r.source.startswith("https://") for r in links)
    assert {r.related for r in related_to(links, "NVDA")} >= {"TSM", "AMD"}
    assert supporting(links, ["NVDA"], ["TSM"], "supplier") is not None
    assert supporting(links, ["NVDA"], ["TSM"], "competitor") is None


@pytest.mark.parametrize(
    ("row", "problem"),
    [
        ("NVDA,NVDA,peer,https://x.example/a,itself as its own peer", "itself"),
        ("NVDA,TSM,friend,https://x.example/a,not a kind of link", "kind"),
        ("NVDA,TSM,supplier,http://x.example/a,plain http is refused", "source"),
    ],
)
def test_bad_relation_rows_are_refused(tmp_path: Path, row: str, problem: str) -> None:
    path = tmp_path / "relations.csv"
    path.write_text(f"entity,related,kind,source,note\n{row}\n", encoding="utf-8")
    with pytest.raises(RelationError, match=problem):
        load_relations(path)


def test_a_duplicate_relation_is_refused(tmp_path: Path) -> None:
    row = "NVDA,TSM,supplier,https://x.example/a,TSMC makes Nvidia's chips"
    path = tmp_path / "relations.csv"
    path.write_text(f"entity,related,kind,source,note\n{row}\n{row}\n", encoding="utf-8")
    with pytest.raises(RelationError, match="duplicate"):
        load_relations(path)


# --- event selection and the priced-in check on controlled data ---------------------------------


def _market(drift_before: float, jump: float, sources: list[str]) -> MarketData:
    """600 business days of quiet returns with GUIDANCE_CUT events about ABC every 40 days.

    Each event has a drift spread over the PRE_DAYS before it and a jump on day 0.
    """
    rng = np.random.default_rng(7)
    n = 600
    start = date(2020, 1, 1)
    days = [start + timedelta(days=i) for i in range(n)]
    mkt = rng.normal(0, 0.01, n)
    abc = 0.8 * mkt + rng.normal(0, 0.004, n)
    event_days = list(range(200, n - 10, 40))
    for k in event_days:
        abc[k - PRE_DAYS : k] += drift_before / PRE_DAYS
        abc[k] += jump
    rows = [
        {
            "event_id": f"cut_{i}",
            "event_type": "GUIDANCE_CUT",
            "entity": "ABC",
            "date": days[k],
            "scheduled": False,
            "source": sources[i % len(sources)],
            "extractor_version": "test",
        }
        for i, k in enumerate(event_days)
    ]
    return MarketData(
        root=Path("test"),
        synthetic=True,
        dates=days,
        returns={"ABC": abc, "MKT": mkt},
        events=pl.DataFrame(rows, schema=EVENT_SCHEMA),
    )


def test_reported_by_keeps_only_stories_the_outlet_broke(tmp_path: Path) -> None:
    data = _market(0.0, -0.03, ["https://www.reuters.com/a", "https://www.cnbc.com/b"])
    every = load_claim(write(tmp_path, **HEADLINE_CLAIM))
    reuters = load_claim(
        write(
            tmp_path, **{**HEADLINE_CLAIM, "id": "clm_cut_reuters_v1"}, reported_by=["reuters.com"]
        )
    )
    all_ids = matching_events(every, data)["event_id"].to_list()
    reuters_ids = matching_events(reuters, data)["event_id"].to_list()
    assert len(reuters_ids) == (len(all_ids) + 1) // 2
    assert set(reuters_ids) == set(all_ids[::2])


def test_a_move_after_the_news_shows_no_movement_before_it(tmp_path: Path) -> None:
    data = _market(0.0, -0.03, ["https://www.reuters.com/a"])
    report = run_backtest(load_claim(write(tmp_path, **HEADLINE_CLAIM)), data)
    assert report.priced_in is not None
    assert report.priced_in.pre_days == PRE_DAYS
    assert report.priced_in.n_events == report.n_effective
    assert report.priced_in.verdict == "No clear movement before the news"


def test_a_move_that_came_first_is_called_priced_in(tmp_path: Path) -> None:
    data = _market(-0.06, -0.01, ["https://www.reuters.com/a"])
    report = run_backtest(load_claim(write(tmp_path, **HEADLINE_CLAIM)), data)
    p = report.priced_in
    assert p is not None
    assert p.hi < 0  # the drift before the news is clearly negative
    assert p.share_before is not None and p.share_before > 0.5
    assert p.verdict.startswith("Most of the move came before the news")


def test_a_drift_the_other_way_is_named(tmp_path: Path) -> None:
    data = _market(0.05, -0.03, ["https://www.reuters.com/a"])
    report = run_backtest(load_claim(write(tmp_path, **HEADLINE_CLAIM)), data)
    assert report.priced_in is not None
    assert report.priced_in.share_before is None
    assert report.priced_in.verdict == "Prices drifted the other way before the news"
