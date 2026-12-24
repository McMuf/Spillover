"""Saved reports: what a claim's page showed on a day, kept so a citation always leads back to it.

The site is rebuilt every hour, so an address that shows "the newest numbers" is no use in a paper.
The grading job therefore saves a claim's numbers whenever they change, in
``reports/<claim>/<day>.json``. The report page and every citation show one of these files, never
the moving numbers. Files are hashed like outcomes, and nothing is edited or deleted: a newer result
is a new file.
"""

from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from spillover.ingest.config import Config, SeriesSpec
from spillover.ledger import hash_record
from spillover.models import Claim

REPORTS_DIR = Path("reports")
DIGITS = 6  # enough for every number shown, and the same on every computer
_NAME = r"^\d{4}-\d{2}-\d{2}(-\d+)?$"
Status = Literal["Proposed", "Supported", "Not supported", "Inconclusive"]
LeftOut = Literal["other_news", "same_days", "after_sample"]


class ReportError(RuntimeError):
    """Raised when a saved report cannot be read or would overwrite history."""


class _Frozen(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ReportSource(_Frozen):
    what: Literal["prices", "dates"]
    name: str
    owner: str
    url: str


class ReportEvent(_Frozen):
    """One prediction whose days are over. Those still ahead are not listed: they have no result."""

    event_id: str
    date: date
    locked_at: datetime
    prediction_sha256: str
    hit: bool | None  # None: it could not be graded
    value: float | None
    counted: bool
    left_out: LeftOut | None  # why a graded result does not count


class ReportHistory(_Frozen):
    """The same test on every past event in the price record. Never part of the outcome."""

    n_matched: int
    n_no_history: int
    n_scheduled_overlap: int
    n_overlap_collapsed: int
    n_effective: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float
    events: list[tuple[date, float]]


class Report(_Frozen):
    schema_version: Literal[1] = 1
    claim_id: Annotated[str, Field(pattern=r"^clm_[a-z0-9_]+$")]
    claim_version: int
    statement: str
    registered_by: str
    registered_at: datetime
    date: date  # the day it was saved (UTC)
    commit: str  # the code and data these numbers were made from
    data_as_of: date
    data_synthetic: bool
    rules_version: str
    engine_version: str
    superseded_by: str | None
    status: Status
    needed: int
    counted: int
    hits: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float | None
    q_value: float | None
    called_it: int | None  # the simple score's cut-offs and result; None where it has none
    busted: int | None
    luck: float | None
    result: Literal["called_it", "busted", "too_close"] | None
    events: list[ReportEvent]
    history: ReportHistory | None
    sources: list[ReportSource]
    sha256: str = ""


# Not part of the numbers: a new day, commit or engine build alone is no reason for a new report.
_WHEN = {"date", "commit", "data_as_of", "engine_version", "sha256"}


class ReportRef(_Frozen):
    """A saved report, as the site lists it."""

    name: str  # its address: the day, and "-2" for a second one that day
    date: date
    status: Status
    counted: int
    needed: int


def rounded(x: float | None) -> float | None:
    return None if x is None else round(x, DIGITS)


def seal(report: Report) -> Report:
    return report.model_copy(update={"sha256": hash_record(report)})


def _order(path: Path) -> tuple[str, int]:
    day, n = path.stem[:10], path.stem[11:]
    return day, int(n) if n.isdigit() else 1


def report_files(root: Path, claim_id: str) -> list[Path]:
    """A claim's saved reports, newest first."""
    return sorted((root / claim_id).glob("*.json"), key=_order, reverse=True)


def load_report(path: Path) -> Report:
    try:
        report = Report.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValidationError) as exc:
        raise ReportError(f"{path}: unreadable report: {exc}") from exc
    if hash_record(report) != report.sha256:
        raise ReportError(f"{path}: its contents do not match its hash; it was edited")
    return report


def report_refs(root: Path, claim_id: str) -> list[ReportRef]:
    return [
        ReportRef(name=p.stem, date=r.date, status=r.status, counted=r.counted, needed=r.needed)
        for p in report_files(root, claim_id)
        for r in [load_report(p)]
    ]


def save_report(root: Path, report: Report) -> Path | None:
    """Save it, or return None when the numbers are the ones already saved last."""
    files = report_files(root, report.claim_id)
    if files:
        last = load_report(files[0])
        if last.model_dump(exclude=_WHEN) == report.model_dump(exclude=_WHEN):
            return None
        if last.date > report.date:
            raise ReportError(f"{files[0]} is newer than {report.date}; reports are append-only")
    same_day = sum(p.stem[:10] == report.date.isoformat() for p in files)
    name = report.date.isoformat() + (f"-{same_day + 1}" if same_day else "")
    path = root / report.claim_id / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(seal(report).model_dump(mode="json"), indent=1, sort_keys=True) + "\n"
    try:
        with path.open("x", encoding="utf-8") as fh:
            fh.write(text)
    except FileExistsError:
        raise ReportError(f"{path} already exists; reports are append-only") from None
    return path


def verify_reports(root: Path) -> tuple[int, list[str]]:
    """How many reports were read, and everything wrong with them."""
    problems: list[str] = []
    files = sorted(p for p in root.glob("*/*") if p.is_file()) if root.exists() else []
    for path in files:
        try:
            r = load_report(path)
        except ReportError as exc:
            problems.append(str(exc))
            continue
        if path.suffix != ".json" or (r.claim_id, r.date.isoformat()) != (
            path.parent.name,
            path.stem[:10],
        ):
            problems.append(f"{path}: the file name does not match what is inside")
        if r.data_synthetic:
            problems.append(f"{path}: made from demo data, which is never saved")
    return len(files), problems


# --- where a claim's numbers come from ------------------------------------------------------------

_PRICE_SITES = {
    "fred": ("FRED series {id}", "https://fred.stlouisfed.org/series/{id}"),
    "tiingo": ("Tiingo, {id}", "https://www.tiingo.com/"),
    "alphavantage": ("Alpha Vantage, {id}", "https://www.alphavantage.co/"),
    "minutes": ("Spillover minute data, {id}", "https://github.com/McMuf/Spillover/releases"),
}
_FOMC = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
_RECORD = "https://github.com/McMuf/Spillover/tree/main/events"


def _price_source(symbol: str, series: dict[str, SeriesSpec]) -> ReportSource | None:
    spec = series.get(symbol)
    if spec is not None and spec.provider == "alias":
        spec = series.get(spec.of or "")
    if spec is None or spec.provider not in _PRICE_SITES:
        return None
    name, url = _PRICE_SITES[spec.provider]
    owner = spec.rights.owner if spec.rights else "Not recorded"
    return ReportSource(
        what="prices", name=name.format(id=spec.id), owner=owner, url=url.format(id=spec.id)
    )


def _date_source(event_type: str, config: Config) -> ReportSource:
    for e in config.events:
        owner = e.rights.owner if e.rights else "Not recorded"
        if e.type == "fomc" and event_type == "FOMC_DECISION":
            return ReportSource(what="dates", name="Fed meeting calendar", owner=owner, url=_FOMC)
        if e.type == "fred_release" and e.event_type == event_type:
            url = f"https://fred.stlouisfed.org/release?rid={e.release_id}"
            return ReportSource(
                what="dates", name=f"FRED release calendar {e.release_id}", owner=owner, url=url
            )
        if e.type == "placebo" and event_type == "RANDOM_DATE":
            return ReportSource(
                what="dates",
                name="Random dates drawn in advance",
                owner=owner,
                url=f"{_RECORD}/placebo",
            )
    return ReportSource(
        what="dates",
        name="Spillover's public event record",
        owner="Spillover contributors",
        url=_RECORD,
    )


def sources_for(claim: Claim, config: Config | None) -> list[ReportSource]:
    """The price series and calendar a claim is graded on, each named once."""
    if config is None:
        return []
    series = {s.symbol: s for s in config.series}
    found = [_price_source(s, series) for s in claim.symbols]
    unique = {s.name: s for s in found if s is not None}
    return [*unique.values(), _date_source(claim.event_type, config)]
