"""Is the pipeline still running? When each scheduled job last succeeded, and when it is late.

Nightly grading failed silently for weeks in December 2026. Two things use this module so that
cannot happen again: the site shows "Grading is delayed", and health.yml keeps one issue open.

The deadline is worked out here, once. The site only compares it with the visitor's clock, so the
notice appears on time even if the site itself has stopped being rebuilt.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from spillover.ingest.http import FetchError, http_get

REPO = "McMuf/Spillover"
LATE_AFTER = timedelta(days=3)
# Workflow name -> does it run on weekdays only? score.yml does, so Saturday and Sunday (UTC) do not
# count against it; otherwise every Monday would look like an outage.
JOBS: Mapping[str, bool] = {"score": True, "ingest": False}
# Watched only once people can sign in. Not part of the site's notice, which is about grading.
PICKS_JOB: Mapping[str, bool] = {"picks": False}

Get = Callable[[str], str]


@dataclass(frozen=True)
class JobHealth:
    job: str
    last_success: datetime | None
    delayed_after: datetime

    def delayed(self, now: datetime) -> bool:
        return now > self.delayed_after


def deadline(last_success: datetime, weekdays_only: bool, late_after: timedelta) -> datetime:
    """``last_success`` plus ``late_after``, not counting weekends for a weekday-only job."""
    if not weekdays_only:
        return last_success + late_after
    at, left = last_success.astimezone(UTC), late_after
    while True:
        midnight = datetime(at.year, at.month, at.day, tzinfo=UTC) + timedelta(days=1)
        if at.weekday() >= 5:
            at = midnight
        elif left <= midnight - at:
            return at + left
        else:
            left -= midnight - at
            at = midnight


def parse_last_success(payload: str, job: str) -> datetime | None:
    """When the newest successful run finished, from GitHub's "list workflow runs" answer."""
    try:
        runs = json.loads(payload)["workflow_runs"]
        return datetime.fromisoformat(runs[0]["updated_at"]).astimezone(UTC) if runs else None
    except (KeyError, TypeError, ValueError) as exc:
        raise FetchError(f"{job}: unexpected answer from GitHub ({type(exc).__name__})") from None


def github_get(token: str) -> Get:
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return lambda url: http_get(url, headers=headers)


def check_jobs(get: Get, now: datetime, jobs: Mapping[str, bool] = JOBS) -> list[JobHealth]:
    """The health of each job. Raises FetchError if GitHub cannot be read."""
    out: list[JobHealth] = []
    for job, weekdays_only in jobs.items():
        last = parse_last_success(
            get(
                f"https://api.github.com/repos/{REPO}/actions/workflows/{job}.yml/runs"
                "?status=success&branch=main&per_page=1"
            ),
            job,
        )
        # A job that has never succeeded is late already.
        after = deadline(last, weekdays_only, LATE_AFTER) if last else now - timedelta(seconds=1)
        out.append(JobHealth(job, last, after))
    return out


def issue_body(late: list[JobHealth]) -> str:
    lines = [
        f"- `{j.job}`: last success "
        + (f"{j.last_success:%Y-%m-%d %H:%M} UTC" if j.last_success else "never")
        for j in late
    ]
    return "\n".join(
        [
            "A scheduled job has not succeeded for 3 days. While it is `score` or `ingest`, the "
            "site says grading is delayed.",
            "",
            *lines,
            "",
            f"Failed runs: https://github.com/{REPO}/actions?query=is%3Afailure",
            "",
            "Opened by `health.yml`, which closes it when the jobs succeed again.",
        ]
    )
