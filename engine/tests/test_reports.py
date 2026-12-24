"""Saved reports: the numbers a citation leads to never change, and never come from demo data."""

import json
from datetime import date
from pathlib import Path

import pytest
from typer.testing import CliRunner

from spillover.cli import app
from spillover.data import load_market_data
from spillover.ingest.config import load_config
from spillover.models import claim_files, load_claim
from spillover.reports import (
    Report,
    ReportError,
    load_report,
    report_refs,
    save_report,
    sources_for,
    verify_reports,
)
from spillover.site_export import SiteData, build_reports, build_site_data, with_reports

from .conftest import CLAIMS, ROOT

runner = CliRunner()
COMMIT = "a" * 40
CLAIM = "clm_fomc_abs_move_spx_v2"


@pytest.fixture(scope="module")
def site() -> SiteData:
    claims = [(load_claim(p), "x") for p in claim_files(CLAIMS)]
    data = load_market_data(ROOT / "fixtures" / "synthetic")
    return build_site_data(claims, data, ROOT / "predictions", ROOT / "outcomes")


@pytest.fixture(scope="module")
def made(site: SiteData) -> dict[str, Report]:
    config = load_config(ROOT / "data" / "sources.ci.toml")
    return {r.claim_id: r for r in build_reports(site, config, date(2027, 1, 5), COMMIT)}


@pytest.fixture
def report(made: dict[str, Report]) -> Report:
    return made[CLAIM].model_copy(update={"data_synthetic": False})


def test_a_report_copies_the_numbers_the_site_shows(
    site: SiteData, made: dict[str, Report]
) -> None:
    rows = {r.claim_id: r for r in site.scoreboard.claims}
    for c in site.claims:
        r = made[c.claim.id]
        assert r.status == c.status and r.counted <= r.needed
        assert r.counted == sum(f.counted for f in c.forward_log)
        row = rows.get(c.claim.id)
        assert (row is None) == (c.superseded_by is not None)
        if row is not None:
            assert (r.counted, r.hits) == (row.effective_events, row.hits)
            assert (r.mean is None) == (row.mean is None)
            assert r.mean is None or r.mean == pytest.approx(row.mean, abs=1e-6)
        if c.backtest is not None:
            assert r.history is not None
            assert len(r.history.events) == r.history.n_effective == c.backtest.n_effective


def test_it_lists_every_finished_event_and_says_why_one_does_not_count(
    site: SiteData, made: dict[str, Report]
) -> None:
    for c in site.claims:
        r = made[c.claim.id]
        finished = [f.event_id for f in c.forward_log if f.status != "open"]
        assert [e.event_id for e in r.events] == finished
        for e in r.events:
            assert (e.left_out is not None) == (e.hit is not None and not e.counted)


def test_it_names_where_the_numbers_come_from(made: dict[str, Report]) -> None:
    def names(claim: str) -> list[str]:
        return [s.name for s in made[claim].sources]

    # The S&P 500 is its own market, so it is named once.
    assert names(CLAIM) == ["FRED series SP500", "Fed meeting calendar"]
    both = ["FRED series NASDAQCOM", "FRED series SP500"]
    assert names("clm_cpi_nasdaq_beyond_spx_v2") == [*both, "FRED release calendar 10"]
    assert names("clm_placebo_random_dates_v3")[-1] == "Random dates drawn in advance"
    assert sources_for(load_claim(CLAIMS / f"{CLAIM}.yaml"), None) == []


def test_a_new_file_is_saved_only_when_the_numbers_change(tmp_path: Path, report: Report) -> None:
    first = save_report(tmp_path, report)
    assert first is not None and first.name == "2027-01-05.json"
    before = first.read_bytes()
    # Another day, commit or price download with the same numbers is not a new report.
    same = {"date": date(2027, 1, 6), "commit": "b" * 40, "data_as_of": date(2027, 1, 6)}
    assert save_report(tmp_path, report.model_copy(update=same)) is None

    changed = report.model_copy(update={"hits": report.hits + 1})
    second = save_report(tmp_path, changed)
    later = changed.model_copy(update={"counted": report.counted + 1, "date": date(2027, 2, 1)})
    third = save_report(tmp_path, later)
    assert second is not None and third is not None
    assert [r.name for r in report_refs(tmp_path, CLAIM)] == [
        "2027-02-01",
        "2027-01-05-2",
        "2027-01-05",
    ]
    assert first.read_bytes() == before
    assert verify_reports(tmp_path) == (3, [])
    with pytest.raises(ReportError, match="append-only"):
        save_report(tmp_path, report)  # an older day than the last one


def test_an_edited_report_is_caught(tmp_path: Path, report: Report) -> None:
    path = save_report(tmp_path, report)
    assert path is not None
    body = json.loads(path.read_text())
    path.write_text(json.dumps({**body, "hits": 8}))
    with pytest.raises(ReportError, match="was edited"):
        load_report(path)
    path.write_text(json.dumps(body))
    path.rename(path.with_name("2027-01-09.json"))
    n, problems = verify_reports(tmp_path)
    assert n == 1 and "file name does not match" in problems[0]


def test_the_site_shows_the_saved_report_or_says_none_is_saved(
    tmp_path: Path, site: SiteData, report: Report
) -> None:
    save_report(tmp_path, report)
    shown = with_reports(site, tmp_path, None, date(2027, 1, 7), "")
    for c in shown.claims:
        saved = c.claim.id == CLAIM
        assert (len(c.reports), c.unsaved_report is None) == ((1, True) if saved else (0, False))


def test_demo_data_is_never_saved(tmp_path: Path, made: dict[str, Report]) -> None:
    out = runner.invoke(app, ["save-reports", "--commit", COMMIT, "--reports", str(tmp_path)])
    assert out.exit_code == 1 and "SYNTHETIC" in out.output
    assert not list(tmp_path.iterdir())
    save_report(tmp_path, made[CLAIM])
    assert "demo data" in verify_reports(tmp_path)[1][0]


def test_the_command_needs_a_whole_commit_id(tmp_path: Path) -> None:
    out = runner.invoke(app, ["save-reports", "--commit", "HEAD", "--reports", str(tmp_path)])
    assert out.exit_code == 1 and "40-character" in out.output


def test_nothing_saved_in_the_repository_was_edited() -> None:
    assert verify_reports(ROOT / "reports")[1] == []
