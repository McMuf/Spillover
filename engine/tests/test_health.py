"""The "Grading is delayed" check: right deadline, one issue, and it never breaks the site build."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from typer.testing import CliRunner

from spillover import cli
from spillover.health import JOBS, LATE_AFTER, PICKS_JOB, check_jobs, deadline, parse_last_success
from spillover.ingest.http import FetchError

runner = CliRunner()


def at(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def answer(when: str | None) -> str:
    return json.dumps({"workflow_runs": [{"updated_at": when}] if when else []})


def test_a_weekday_job_is_not_late_just_because_of_a_weekend() -> None:
    # Friday's run finished early Saturday UTC. Three weekdays later is the end of Wednesday.
    assert deadline(at("2026-12-19T01:38"), True, LATE_AFTER) == at("2026-12-24T00:00")
    assert deadline(at("2026-12-17T12:00"), True, LATE_AFTER) == at("2026-12-22T12:00")
    assert deadline(at("2026-12-14T12:00"), True, LATE_AFTER) == at("2026-12-17T12:00")
    assert deadline(at("2026-12-18T12:00"), False, LATE_AFTER) == at("2026-12-21T12:00")


def test_the_december_2026_outage_would_have_been_caught() -> None:
    """The last good score run was December 2; every run after it failed."""
    answers = {"score": "2026-12-02T17:52:00Z", "ingest": "2026-12-22T21:00:00Z"}

    def get(url: str) -> str:
        return answer(next(v for k, v in answers.items() if f"/{k}.yml/" in url))

    now = at("2026-12-22T22:00")
    assert [j.job for j in check_jobs(get, now) if j.delayed(now)] == ["score"]
    early = at("2026-12-03T12:00")
    assert not check_jobs(get, early)[0].delayed(early)


def test_the_picks_job_is_watched_only_when_asked() -> None:
    now = at("2026-12-22T22:00")
    assert [j.job for j in check_jobs(lambda _: answer(None), now)] == ["score", "ingest"]
    watch = {**JOBS, **PICKS_JOB}
    assert check_jobs(lambda _: answer(None), now, watch)[-1].job == "picks"


def test_a_job_that_never_succeeded_is_late_and_a_strange_answer_is_an_error() -> None:
    now = datetime.now(UTC)
    assert all(
        j.delayed(now) and j.last_success is None for j in check_jobs(lambda _: answer(None), now)
    )
    for bad in ("not json", "{}", '{"workflow_runs": [{}]}', "[]"):
        with pytest.raises(FetchError):
            parse_last_success(bad, "score")


def test_the_issue_file_is_written_only_when_something_is_late(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    out = tmp_path / "health.md"
    fresh = datetime.now(UTC).isoformat()
    monkeypatch.setattr(cli, "github_get", lambda _token: lambda _url: answer(fresh))
    assert runner.invoke(cli.app, ["health", "--issue", str(out)]).exit_code == 0
    assert not out.exists()

    old = (datetime.now(UTC) - timedelta(days=30)).isoformat()
    monkeypatch.setattr(cli, "github_get", lambda _token: lambda _url: answer(old))
    assert runner.invoke(cli.app, ["health", "--issue", str(out)]).exit_code == 0
    assert "`score`" in out.read_text() and "`ingest`" in out.read_text()


def test_an_unreachable_github_never_stops_the_site_build(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def down(_url: str) -> str:
        raise FetchError("HTTP 503")

    monkeypatch.setattr(cli, "github_get", lambda _token: down)
    done = runner.invoke(cli.app, ["export-site", "--health", "--out", str(tmp_path)])
    assert done.exit_code == 0, done.output
    assert json.loads((tmp_path / "site.json").read_text())["meta"]["jobs"] == []
    assert runner.invoke(cli.app, ["health"]).exit_code == 1, "but the check itself must say so"
