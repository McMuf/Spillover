"""The daily fingerprint of people's picks, and a private backup of them.

Picks live in a small database, never in git. Once a day the database hashes every pick made or
ended the day before, and this module writes only that day's hash and count to ``picks/``, which the
existing OpenTimestamps step then stamps. That shows later that no pick was changed, without saying
who picked what. The hashing itself is in ``db/migrations``; nothing here reads or changes a grade.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from spillover.ingest.http import http_get, http_post_json

PICKS_DIR = Path("picks")
PAGE = 1000


class PicksError(RuntimeError):
    """The record of picks does not hold together, or the database gave a strange answer."""


class DayDigest(BaseModel):
    """What is made public about one day: how many picks, and one hash over all of them."""

    model_config = ConfigDict(extra="forbid")

    day: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    picks: int = Field(ge=0)
    fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")


class _ClosedDay(DayDigest):
    unmatched: int = Field(ge=0)


Ask = Callable[[str, dict[str, Any] | None], str]
"""Path, and a JSON body to POST (None: GET). Returns the answer's text."""


def database(url: str, secret_key: str) -> Ask:
    if not re.fullmatch(r"https://[a-z0-9.-]+/?", url):
        raise PicksError("SUPABASE_URL must look like https://yourproject.supabase.co")
    if not re.fullmatch(r"[\x21-\x7e]+", secret_key):
        raise PicksError("SUPABASE_SECRET_KEY is missing or has a space or line break in it")
    base, headers = url.rstrip("/"), {"apikey": secret_key}

    def ask(path: str, body: dict[str, Any] | None = None) -> str:
        if body is None:
            return http_get(f"{base}{path}", headers=headers)
        return http_post_json(f"{base}{path}", body, headers=headers)

    return ask


def digest_path(root: Path, day: str) -> Path:
    return root / day[:4] / f"{day}.json"


def close_days(ask: Ask, root: Path) -> list[Path]:
    """Fingerprint every finished day and write the new ones. Never rewrites a published day.

    Raises if the database no longer agrees with what was published, after writing whatever is new.
    """
    try:
        days = TypeAdapter(list[_ClosedDay]).validate_json(ask("/rest/v1/rpc/close_days", {}))
    except ValidationError as exc:
        raise PicksError(
            f"unexpected answer from the database ({exc.error_count()} errors)"
        ) from None
    problems: list[str] = []
    written: list[Path] = []
    for d in days:
        path = digest_path(root, d.day)
        public = DayDigest(day=d.day, picks=d.picks, fingerprint=d.fingerprint)
        if d.unmatched:
            problems.append(f"{d.day}: {d.unmatched} pick(s) changed after the day was closed")
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(public.model_dump_json(indent=2) + "\n", encoding="utf-8")
            written.append(path)
        elif DayDigest.model_validate_json(path.read_text(encoding="utf-8")) != public:
            problems.append(f"{d.day}: the database and the published fingerprint differ")
    known = {d.day for d in days}
    gone = [p.stem for p in sorted(root.glob("*/*.json")) if p.stem not in known]
    problems += [f"{day}: published, but missing from the database" for day in gone]
    if problems:
        raise PicksError("; ".join(problems))
    return written


def _rows(ask: Ask, path: str, order: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    while True:
        got = json.loads(
            ask(f"{path}?select=*&order={order}&limit={PAGE}&offset={len(rows)}", None)
        )
        if not isinstance(got, list):
            raise PicksError(f"unexpected answer for {path}")
        rows += got
        if len(got) < PAGE:
            return rows


def _people(ask: Ask) -> list[dict[str, Any]]:
    """Each account's id and email: without the email, a lost database could not be rebuilt."""
    people: list[dict[str, Any]] = []
    page = 1
    while True:
        got = json.loads(ask(f"/auth/v1/admin/users?page={page}&per_page={PAGE}", None)).get(
            "users"
        )
        if not isinstance(got, list):
            raise PicksError("unexpected answer for the account list")
        people += [{"id": u["id"], "email": u.get("email")} for u in got]
        if len(got) < PAGE:
            return people
        page += 1


def backup(ask: Ask) -> dict[str, list[dict[str, Any]]]:
    """Everything needed to rebuild the database. Personal data: only ever save it privately."""
    return {
        "people": _people(ask),
        "profiles": _rows(ask, "/rest/v1/profiles", "id"),
        "picks": _rows(ask, "/rest/v1/picks", "id"),
        "daily_digests": _rows(ask, "/rest/v1/daily_digests", "day"),
    }
