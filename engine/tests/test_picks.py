"""The daily fingerprint job: publishes only a hash and a count, and speaks up when they disagree."""

import json
from pathlib import Path
from typing import Any

import pytest
from typer.testing import CliRunner

from spillover import cli
from spillover.frozen import frozen_violations
from spillover.ledger import prediction_files
from spillover.picks import PAGE, PicksError, backup, close_days, database

A, B = "a" * 64, "b" * 64


def day(name: str, fingerprint: str = A, picks: int = 3, unmatched: int = 0) -> dict[str, Any]:
    return {"day": name, "picks": picks, "fingerprint": fingerprint, "unmatched": unmatched}


def answers(*days: dict[str, Any]) -> Any:
    return lambda _path, _body=None: json.dumps(days)


def test_it_publishes_only_the_count_and_the_fingerprint(tmp_path: Path) -> None:
    written = close_days(answers(day("2026-12-30")), tmp_path)
    assert written == [tmp_path / "2026" / "2026-12-30.json"]
    assert json.loads(written[0].read_text()) == {
        "day": "2026-12-30",
        "picks": 3,
        "fingerprint": A,
    }
    # The timestamping step finds it the same way it finds predictions.
    assert prediction_files(tmp_path) == written


def test_a_published_day_is_never_rewritten(tmp_path: Path) -> None:
    [first] = close_days(answers(day("2026-12-30")), tmp_path)
    before = first.read_bytes()
    assert close_days(answers(day("2026-12-30")), tmp_path) == []
    with pytest.raises(PicksError, match="2026-12-30: the database and the published"):
        close_days(answers(day("2026-12-30", B)), tmp_path)
    assert first.read_bytes() == before


def test_a_changed_or_missing_day_is_reported_after_the_new_ones_are_saved(tmp_path: Path) -> None:
    close_days(answers(day("2026-12-30")), tmp_path)
    with pytest.raises(PicksError, match=r"2026-12-31: 1 pick\(s\) changed.*2026-12-30: published"):
        close_days(answers(day("2026-12-31", unmatched=1)), tmp_path)
    assert (tmp_path / "2026" / "2026-12-31.json").exists()


@pytest.mark.parametrize("bad", ["../../x", "2026-1-1"])
def test_a_strange_answer_writes_nothing(tmp_path: Path, bad: str) -> None:
    with pytest.raises(PicksError, match="unexpected answer"):
        close_days(answers(day(bad)), tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_the_address_and_key_are_checked_before_anything_is_sent() -> None:
    with pytest.raises(PicksError, match="SUPABASE_URL"):
        database("http://x.supabase.co", "sb_secret_x")
    with pytest.raises(PicksError, match="SUPABASE_SECRET_KEY"):
        database("https://x.supabase.co", "sb_secret_x\nX-Evil: 1")


def test_the_backup_reads_every_page_and_keeps_only_what_a_rebuild_needs() -> None:
    picks = [{"id": i} for i in range(PAGE + 5)]

    def ask(path: str, _body: object = None) -> str:
        if path.startswith("/auth/"):
            return json.dumps(
                {"users": [{"id": "u", "email": "e", "user_metadata": {"name": "n"}}]}
            )
        offset = int(path.rsplit("offset=", 1)[1])
        return json.dumps(picks[offset : offset + PAGE] if "/picks?" in path else [])

    saved = backup(ask)
    assert saved["picks"] == picks
    assert saved["people"] == [{"id": "u", "email": "e"}]


def test_the_backup_refuses_to_land_in_the_public_repository() -> None:
    result = CliRunner().invoke(cli.app, ["backup-picks", "picks/backup.json"])
    assert result.exit_code == 1
    assert "outside this folder" in result.output


def test_the_health_check_reads_the_switch_from_the_workflow(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[dict[str, bool]] = []
    monkeypatch.setattr(cli, "check_jobs", lambda _get, _now, jobs: seen.append(jobs) or [])
    for value in ("true", "false"):
        result = CliRunner().invoke(cli.app, ["health"], env={"WATCH_PICKS": value})
        assert result.exit_code == 0
    assert ["picks" in jobs for jobs in seen] == [True, False]


def test_a_pull_request_cannot_touch_the_fingerprints() -> None:
    problems = frozen_violations(
        [("A", "picks/2026/2026-12-30.json")], read_base=lambda _: "", read_head=lambda _: ""
    )
    assert len(problems) == 1
