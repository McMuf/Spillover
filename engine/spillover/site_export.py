"""Export everything the static website needs as one typed JSON file.

The Pydantic models here are the contract with the web app: ``spillover schema`` turns them into
``schemas/site.schema.json`` and the web build turns that into TypeScript types, so a field change
becomes a compile error in the UI instead of a runtime surprise.

Nothing machine-local is exported (no filesystem paths, no timestamps from the wall clock), so the
output is deterministic for the same inputs.
"""

from __future__ import annotations

import math
import tempfile
from collections.abc import Callable
from dataclasses import asdict
from datetime import date, datetime, timedelta
from itertools import zip_longest
from pathlib import Path
from typing import Any, Literal

import polars as pl
from pydantic import BaseModel, ConfigDict

from spillover.clear_chance import chance_ladder, report_chance
from spillover.data import DataError, MarketData
from spillover.eventstore import load_records
from spillover.eventstudy import (
    HORIZONS,
    MAX_RANK_DAYS,
    BacktestReport,
    Baseline,
    HorizonStat,
    Measure,
    PricedIn,
    WindowPath,
    compute_stat,
    contaminated_days,
    fdr_adjust,
    has_history,
    horizon_profile,
    matching_events,
    mean_window_path,
    run_backtest,
)
from spillover.extractor import Extraction, ExtractionError
from spillover.gold import GOLD_FILE, GoldError, GoldRow, evaluate_gold, load_gold
from spillover.ideas import idea_key
from spillover.ingest.config import Config
from spillover.ingest.discussions import Discussions
from spillover.ingest.filings import SOURCE as FILINGS_SOURCE
from spillover.ingest.gdelt import MARKET_WORDS, GdeltHeadline
from spillover.lanes import describe_changes, lane_files, load_challenge, load_replication
from spillover.ledger import (
    RULES_VERSION,
    Prediction,
    engine_version,
    load_prediction,
    prediction_files,
)
from spillover.lookup import END_OFFSET, LookupResult, look_up_all
from spillover.models import Claim, superseded_ids
from spillover.placebo_events import BACKTEST_ONLY_PREFIX
from spillover.previews import PreviewResult, preview_all
from spillover.relations import Relation, supporting
from spillover.replicate import load_result, result_path
from spillover.reports import (
    DIGITS,
    LeftOut,
    Report,
    ReportEvent,
    ReportHistory,
    ReportRef,
    ReportSource,
    report_refs,
    rounded,
    sources_for,
)
from spillover.rules_extractor import COMPANIES_FILE, RulesExtractor, shown_event_type
from spillover.scoreboard import (
    FDR_LEVEL,
    build_scoreboard,
    effective_outcomes,
    verdict_sample,
)
from spillover.scoring import load_outcome, outcome_files, prediction_symbols, window_closed
from spillover.simple_score import cut_offs
from spillover.simple_score import result as score_result
from spillover.taxonomy import EXTRACTABLE, NONE, TAXONOMY, Origin

REPO = "McMuf/Spillover"


class _M(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- scoreboard --------------------------------------------------------------------------------


class CalibrationBin(_M):
    range: tuple[float, float]
    n: int
    mean_confidence: float | None
    hit_rate: float | None
    hit_rate_ci: tuple[float, float] | None


class ScoreboardClaim(_M):
    claim_id: str
    version: int
    statement: str
    instrument: str
    registered_by: str
    registered_at: str | None
    event_type: str
    expected_sign: Literal["positive", "negative"]
    measure: str
    baseline: str
    placebo: bool
    status: Literal["Proposed", "Supported", "Not supported", "Inconclusive"]
    forward_events: int
    effective_events: int
    events_after_verdict: int  # forward events after the fixed sample; shown, never counted
    min_events: int
    excluded_scheduled_overlap: int
    collapsed_overlapping: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float | None
    q_value: float | None
    beat_baseline: bool
    hits: int
    hit_rate: float | None
    hit_rate_ci: tuple[float, float] | None
    synthetic: bool


class Contributor(_M):
    registered_by: str
    claims_registered: int
    claims_with_verdict: int
    share_supported: float | None
    effective_events: int
    hit_rate: float | None
    hit_rate_ci: tuple[float, float] | None
    small_sample: bool
    small_sample_note: str | None
    calibration: list[CalibrationBin]


class AnalystRecord(_M):
    """An AI analyst's track record, kept apart from the people's (claims with an ``analyst``)."""

    name: str
    models: list[str]
    operators: list[str]  # the people who opened its pull requests
    claims_registered: int
    claims_with_verdict: int
    share_supported: float | None
    effective_events: int
    hit_rate: float | None
    hit_rate_ci: tuple[float, float] | None
    small_sample: bool
    small_sample_note: str | None
    calibration: list[CalibrationBin]


class PlaceboInfo(_M):
    claims: list[str]
    alert: bool
    message: str


class Scoreboard(_M):
    schema_version: Literal[1]
    rules_version: str
    engine_version: str
    as_of: date | None
    synthetic: bool
    claims: list[ScoreboardClaim]
    contributors: list[Contributor]
    analysts: list[AnalystRecord]
    calibration: list[CalibrationBin]
    placebo: PlaceboInfo
    notes: list[str]


# --- per-claim evidence ------------------------------------------------------------------------


class EventStatOut(_M):
    event_id: str
    event_date: date
    car: float
    value: float


class ClearChanceOut(_M):
    """How likely the claim is to reach a clear answer if its past pattern is real. Advice only."""

    n_history: int
    events: int
    chance: float
    points_as_claimed: bool
    events_for_good: int | None
    per_year: float | None


class SimpleScoreOut(_M):
    """Hits next to what luck gives. Display only: never part of the verdict or the scoreboard."""

    needed: int
    counted: int
    hits: int
    called_it: int  # this many hits or more
    busted: int  # this many hits or fewer
    luck: float  # how often ordinary days alone reach either end
    result: Literal["called_it", "busted", "too_close"] | None  # None until every event is in


class Backtest(_M):
    claim_id: str
    statement: str
    instrument: str
    baseline: str
    measure: str
    expected_sign: Literal["positive", "negative"]
    window_days: int
    data_synthetic: bool
    as_of: date
    n_matched: int
    n_no_history: int
    n_scheduled_overlap: int
    n_overlap_collapsed: int
    n_effective: int
    min_events: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float
    verdict: str
    events: list[EventStatOut]
    # Check-ins over longer horizons (1 week to 5 years), from past events. Descriptive only.
    horizons: list[HorizonOut]
    # Did prices move before the news? Same statistic over the days before day 0. Descriptive only.
    priced_in: PricedInOut | None
    # None: too few past events to say.
    clear_chance: ClearChanceOut | None


class PricedInOut(_M):
    pre_days: int
    n_events: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    event_mean: float | None
    share_before: float | None
    verdict: str


class Chart(_M):
    days: list[int]
    mean: list[float]
    lo: list[float]
    hi: list[float]
    n_events: int
    event_window_end: int
    estimation_end: int


class CheckIn(_M):
    """A frozen prediction's statistic at a longer horizon: descriptive, never graded."""

    label: str  # "1 week", "1 month", ...
    due: date  # when it can be measured (calendar estimate of the trading-day horizon)
    value: float | None  # None until the data reaches it


class HorizonOut(_M):
    """The claim's statistic over a longer window, from past events. Descriptive, never graded."""

    label: str
    n_days: int
    n_events: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    note: str | None


class ForwardRow(_M):
    event_id: str
    event_date: date
    created_at: datetime
    sha256: str
    status: Literal["open", "closed", "graded"]
    hit: bool | None
    value: float | None
    # One of the events the score and the verdict rest on. A graded event can be left out: its days
    # overlapped other scheduled news, or it came after the fixed sample was complete.
    counted: bool
    left_out: LeftOut | None  # why a graded event is not counted
    proof: Literal["none", "present"]
    checkins: list[CheckIn]


class EvidenceOut(_M):
    kind: Literal["link", "replication", "placebo", "data"]
    ref: str
    note: str


class ChallengeOut(_M):
    id: str
    aspect: Literal["definition", "baseline", "sample", "data", "timing", "other"]
    argument: str
    evidence: list[EvidenceOut]
    submitted_by: str
    submitted_at: str | None


class ReplicationResultOut(_M):
    n_matched: int
    n_effective: int
    min_events: int
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float
    verdict: str
    as_of: str
    data_synthetic: bool


class ReplicationOut(_M):
    id: str
    rationale: str
    changes: dict[str, str]
    submitted_by: str
    submitted_at: str | None
    result: ReplicationResultOut | None


class ResponseOut(_M):
    claim_id: str
    stance: Literal["counter", "refine"]
    statement: str


class SiteClaim(_M):
    claim: Claim
    yaml: str
    status: Literal["Draft", "Proposed", "Supported", "Not supported", "Inconclusive"]
    backtest: Backtest | None
    backtest_error: str | None
    chart: Chart | None
    forward_log: list[ForwardRow]
    event_ids: list[str]
    challenges: list[ChallengeOut]
    replications: list[ReplicationOut]
    # The newer registered version that replaced this one, or None. Superseded claims keep their
    # page and record but are left out of lists and counts.
    superseded_by: str | None
    # What the claim tests, without its direction: event|who|market|window|measure|against|outlets.
    # Claims that share the first three parts are related.
    idea: str
    # Claims written in answer to this one (counter-claims and refinements), each graded on its own.
    responses: list[ResponseOut]
    # For a second-order claim: the reviewed link it relies on, or None when it is not listed.
    relation_source: Relation | None
    # Only for registered claims on the size of moves, where we know what luck gives. Never for
    # control tests, which have nothing to call.
    score: SimpleScoreOut | None
    # Saved reports, newest first: what this claim showed on a day, for citing (see reports.py).
    reports: list[ReportRef]
    # The same report made just now, while none has been saved yet. It has no lasting address.
    unsaved_report: Report | None


class EventClaimStat(_M):
    claim_id: str
    effective: bool
    value: float | None


class SiteEvent(_M):
    event_id: str
    event_type: str
    entities: list[str]
    date: date
    scheduled: bool
    source: str
    claims: list[EventClaimStat]


class JobStatus(_M):
    """A scheduled job and the moment it counts as late (see spillover.health)."""

    job: str
    last_success: datetime | None
    delayed_after: datetime


class SiteMeta(_M):
    repo: str
    engine_version: str
    rules_version: str
    data_synthetic: bool
    data_as_of: date
    # Symbols with daily prices in the cache: a claim on any other symbol can freeze predictions
    # but cannot be graded until a price source for it is added.
    priced_symbols: list[str]
    # Scheduled jobs, so the site can say when grading is delayed. Empty: not checked in this build.
    jobs: list[JobStatus]


class LabelCandidate(_M):
    """A recent headline for a person to label. The labeler's own answer is deliberately left out,
    so the person labels blind instead of agreeing with it."""

    headline_id: str
    title: str
    source: str
    url: str
    published_at: datetime


class EventTypeInfo(_M):
    name: str
    definition: str


class LabelerAccuracy(_M):
    """The free labeler scored against the people's labels in labels/gold.jsonl."""

    extractor_version: str
    gold_sha256: str
    n_scored: int
    type_accuracy: float | None
    entity_precision: float | None
    entity_recall: float | None
    low_confidence_rate: float | None
    n_positive: int  # gold rows that are real events, not "none of the above"
    majority_baseline: float | None  # what always giving the most common answer would score
    event_recall: float | None  # of real events in the gold set, the share typed right
    event_precision: float | None  # of the labeler's event answers, the share that were right
    measurable: bool  # enough real events (gold.MIN_POSITIVES) for accuracy to mean anything


class GoldLabel(_M):
    """A label a person already gave (labels/gold.jsonl is public in the repo anyway)."""

    title: str
    source: str
    expected_type: str
    expected_entities: list[str]


class Labeling(_M):
    candidates: list[LabelCandidate]
    event_types: list[EventTypeInfo]
    gold_rows: int
    # The labels already in the repo, so the page can download the complete file to replace it.
    gold: list[GoldLabel]
    accuracy: LabelerAccuracy | None


class TaxonomyEntry(_M):
    """An event type a claim can name, where its events come from, and how many are in the data."""

    name: str
    definition: str
    origin: Literal["headlines", "calendar", "prices", "filings", "control"]
    past_events: int


class NewsSource(_M):
    """Where a story was reported. Spillover links to sources; it never copies articles."""

    title: str | None  # the headline, when the event came from a headline or a filing
    url: str | None
    source: str  # feed name (fed-press, sec-8k, ...) or a plain description for calendars
    published_at: datetime | None


class NewsStory(_M):
    """A recent real-world event, whether or not any claim is about it yet."""

    event_id: str
    event_type: str
    origin: Literal["headlines", "calendar", "prices", "filings", "control"]
    date: date
    entities: list[str]
    scheduled: bool
    sources: list[NewsSource]
    claim_ids: list[str]  # registered claims this event triggers


class LiveHeadline(_M):
    """A current headline from the GDELT Project, labeled by the free rules labeler.

    Shown on the News tab only; never written to the event ledger (see spillover.ingest.gdelt).
    """

    headline_id: str
    title: str
    url: str
    domain: str
    seen_at: datetime
    image: str | None  # the publisher's preview image link (https), loaded live by the browser
    event_type: str  # NONE when it fits no event type
    entities: list[str]
    confidence: Literal["high", "medium", "low"]


class CommunityQuestion(_M):
    """A question someone asked in the repository's Q&A discussions. Display only."""

    number: int
    title: str
    url: str
    author: str | None
    created_at: datetime
    updated_at: datetime
    excerpt: str
    comments: int
    upvotes: int
    answered: bool


class CommunityThread(_M):
    """The discussion thread on a claim or event page, by its term ("claim:<id>")."""

    term: str
    url: str
    comments: int


class CommunityComment(_M):
    """A public comment on one of the discussions above. Display only."""

    on: str  # "claim:<id>", "event:<id>", or a question's title
    url: str
    author: str
    created_at: datetime
    excerpt: str


class SiteIcons(_M):
    """Real icons stored with the site (paths relative to the page): outlets, companies, people.

    Built by spillover.ingest.icons; a name missing here has no icon, and the site never draws a
    stand-in letter for it.
    """

    domains: dict[str, str]  # news outlet domain (without "www.") -> "icons/<file>"
    symbols: dict[str, str]  # ticker -> "icons/<file>", for companies without a bundled mark
    people: dict[str, str]  # GitHub handle -> "icons/<file>"


class LookupEvent(_M):
    """One past report on a lookup page."""

    event_id: str
    date: date
    move: float  # the market's return over the window
    size_rank: float | None  # share of ordinary stretches that moved less; None: not counted
    shared_with: list[str]  # other scheduled reports in the same days, so it is not counted


class ChancePoint(_M):
    events: int
    chance: float


class Lookup(_M):
    """What a market did after every past report of one kind. History only, never graded."""

    report: str  # page name: fed, cpi, jobs
    market: str  # page name: sp500, nasdaq, dollar, yen
    event_type: str
    symbol: str
    window_days: int
    n_counted: int
    n_bigger: int
    n_up: int
    ordinary_up: float | None
    n_ordinary: int
    mean: float | None  # average size rank minus one half, as in a "bigger move" claim's backtest
    ci_lo: float | None
    ci_hi: float | None
    p_value: float
    q_value: float | None  # adjusted for checking every pairing; None: too few reports
    verdict: Literal["bigger", "smaller", "too_close", "too_few"]
    n_no_history: int
    next_date: date | None
    events: list[LookupEvent]
    claim_ids: list[str]  # live registered claims about the same report and market
    # How likely a "bigger move" claim on this pairing is to get a clear answer, by its size.
    chances: list[ChancePoint]


class Preview(_M):
    """What past data says about one hunch. History only, never graded."""

    event_type: str
    symbol: str
    end_offset: int  # trading days after the news
    measure: Literal["abs_excess_return", "abnormal_return"]
    baseline: Literal["constant_mean", "factor_only"]
    n_counted: int
    n_over: int  # moved more than usual, rose, or beat the wider market
    n_under: int  # the other way; a move of exactly nothing is in neither count
    typical: float | None  # the share of ordinary stretches that would do the same
    n_shared: int  # left out: other scheduled news in the same days
    n_no_history: int
    since: date | None  # the first event counted
    next_date: date | None
    mean: float | None
    ci_lo: float | None
    ci_hi: float | None
    p_value: float
    q_value: float | None  # adjusted for `checked` questions; None: too few events
    checked: int
    verdict: Literal["above", "below", "too_close", "too_few"]
    levels: list[float]  # one per counted event, oldest first; 0.5 is a normal day
    # For a claim on the side the past average points to. The other side is unlikely to be clear.
    chance: ClearChanceOut | None


EMPTY_ICONS = SiteIcons(domains={}, symbols={}, people={})


class Community(_M):
    """Questions, comments and counts from GitHub Discussions, read when the site was built.

    Never part of the record: questions, comments and reactions cannot change a grade.
    """

    ask_category: str | None  # the Q&A category's slug; None when questions are not set up
    questions: list[CommunityQuestion]
    threads: list[CommunityThread]
    comments: list[CommunityComment]  # newest first
    fetched_at: datetime | None  # None when this build could not read GitHub


NEWS_DAYS = 120  # stories from this many days before the data's last day
NEWS_MAX = 150
NEWS_SOURCES_MAX = 5


class SiteData(_M):
    schema_version: Literal[1]
    meta: SiteMeta
    claims: list[SiteClaim]
    events: list[SiteEvent]
    scoreboard: Scoreboard
    labeling: Labeling
    taxonomy: list[TaxonomyEntry]
    news: list[NewsStory]
    upcoming: list[NewsStory]  # the next scheduled events (claims already wait for them)
    headlines: list[LiveHeadline]  # latest general news (GDELT), display only
    community: Community  # questions and discussion counts (GitHub Discussions), display only
    icons: SiteIcons  # real icons stored with the site, so nothing shows a placeholder
    relations: list[Relation]  # reviewed second-order links (labels/relations.csv)
    lookups: list[Lookup]  # every scheduled report paired with every market it can be checked on
    previews: list[Preview]  # every question the hunch page can answer


EMPTY_COMMUNITY = Community(
    ask_category=None, questions=[], threads=[], comments=[], fetched_at=None
)


def community_from(found: Discussions, fetched_at: datetime) -> Community:
    return Community(
        ask_category=found.ask_category,
        questions=[CommunityQuestion.model_validate(asdict(q)) for q in found.questions],
        threads=[CommunityThread.model_validate(asdict(t)) for t in found.threads],
        comments=[CommunityComment.model_validate(asdict(c)) for c in found.comments],
        fetched_at=fetched_at,
    )


def site_json_schema() -> dict[str, Any]:
    # Serialization mode: fields with defaults are always present in the exported JSON.
    schema = SiteData.model_json_schema(mode="serialization")
    schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    schema["title"] = "Spillover site data"
    return schema


# --- building ----------------------------------------------------------------------------------


def build_taxonomy(data: MarketData) -> list[TaxonomyEntry]:
    counts: dict[str, int] = {}
    if data.events.height:
        per = data.events.group_by("event_type").agg(pl.col("event_id").n_unique())
        counts = dict(zip(per["event_type"].to_list(), per["event_id"].to_list(), strict=True))
    return [
        TaxonomyEntry(
            name=t.name,
            definition=t.definition,
            origin=t.origin,
            past_events=int(counts.get(t.name, 0)),
        )
        for t in TAXONOMY
    ]


UPCOMING_MAX = 8


def label_headlines(
    items: list[GdeltHeadline], companies: Path = COMPANIES_FILE
) -> list[LiveHeadline]:
    """Tag each headline with the free labeler's answer, validated like a ledger extraction."""
    rules = RulesExtractor.load(companies) if companies.exists() else None
    out: list[LiveHeadline] = []
    for h in items:
        ex = (
            Extraction.model_validate(rules.label(h.title))
            if rules
            else Extraction(event_type=NONE, entities=[], confidence="low")
        )
        event_type = shown_event_type(h.title, ex.event_type)
        # Off-topic stories (a house listing, a fashion piece) match GDELT's query through words
        # deep in the article. Keep such a headline only if it is itself about companies or
        # markets. Headlines from an outlet's own business feed ("feed-") are on topic already.
        from_feed = h.headline_id.startswith("feed-")
        if (
            not from_feed
            and event_type == NONE
            and not ex.entities
            and not MARKET_WORDS.search(h.title)
        ):
            continue
        out.append(
            LiveHeadline(
                headline_id=h.headline_id,
                title=h.title,
                url=h.url,
                domain=h.domain,
                seen_at=h.seen_at,
                image=h.image,
                event_type=event_type,
                entities=ex.entities,
                confidence=ex.confidence,
            )
        )
    return out


def balanced[T](items: list[T], is_event: Callable[[T], bool]) -> list[T]:
    """Alternate items the labeler thinks are events with items it thinks are not.

    A gold set of nothing but "none of the above" cannot measure a labeler (always answering NONE
    would score 100%), so people are offered real-event candidates as often as the rest. The order
    never reveals which is which, and the labeler's answer is never shown.
    """
    events = [i for i in items if is_event(i)]
    others = [i for i in items if not is_event(i)]
    out: list[T] = []
    for a, b in zip_longest(events, others):
        out.extend(x for x in (a, b) if x is not None)
    return out


def headline_candidates(items: list[LiveHeadline]) -> list[LabelCandidate]:
    items = balanced(items, lambda h: h.event_type != NONE)
    return [
        LabelCandidate(
            headline_id=h.headline_id,
            title=h.title,
            source=f"gdelt-{h.domain}",
            url=h.url,
            published_at=h.seen_at,
        )
        for h in items
    ]


def build_news(
    data: MarketData,
    event_to_claims: dict[str, list[str]],
    store: Path | None,
    today: date | None = None,
) -> tuple[list[NewsStory], list[NewsStory]]:
    """(news, upcoming): what already happened, newest first, and the next scheduled events.

    Scheduled dates are known months ahead (predictions are frozen before them), so anything after
    ``today`` is "coming up", never news.
    """
    today = today or data.as_of
    origin: dict[str, Origin] = {t.name: t.origin for t in TAXONOMY}
    ev = data.events
    if ev.height == 0:
        return [], []
    cutoff = today - timedelta(days=NEWS_DAYS)
    recent = ev.filter(
        (pl.col("date") >= cutoff) & ~pl.col("event_id").str.starts_with(BACKTEST_ONLY_PREFIX)
    )
    by_event: dict[str, list[NewsSource]] = {}
    if store is not None:
        for r in sorted(load_records(store), key=lambda r: (r.published_at, r.headline_id)):
            by_event.setdefault(r.event_id, []).append(
                NewsSource(title=r.title, url=r.url, source=r.source, published_at=r.published_at)
            )
    stories: list[NewsStory] = []
    for event_id in recent["event_id"].unique(maintain_order=True).to_list():
        rows = recent.filter(pl.col("event_id") == event_id)
        first = rows.row(0, named=True)
        kind: Origin = origin.get(first["event_type"], "headlines")
        if kind == "control":
            continue  # placebo days are a test of the engine, not news
        sources = by_event.get(event_id, [])[:NEWS_SOURCES_MAX]
        if not sources:
            src = str(first["source"])
            is_url = src.startswith(("https://", "http://"))
            sources = [
                NewsSource(
                    title=None,
                    url=src if is_url else None,
                    source=src if not is_url else src.split("/")[2],
                    published_at=None,
                )
            ]
        stories.append(
            NewsStory(
                event_id=event_id,
                event_type=first["event_type"],
                origin=kind,
                date=first["date"],
                entities=sorted({e for e in rows["entity"].to_list() if e and e != "NONE"}),
                scheduled=bool(first["scheduled"]),
                sources=sources,
                claim_ids=sorted(set(event_to_claims.get(event_id, []))),
            )
        )
    past = sorted(
        (s for s in stories if s.date <= today), key=lambda s: (s.date, s.event_id), reverse=True
    )
    ahead = sorted(
        (s for s in stories if s.date > today and s.scheduled), key=lambda s: (s.date, s.event_id)
    )
    return past[:NEWS_MAX], ahead[:UPCOMING_MAX]


def build_lookups(results: list[LookupResult], claims: list[Claim]) -> list[Lookup]:
    """Every pairing, with its p-value adjusted for having checked all of them, as claims are."""
    enough = [r for r in results if r.backtest.n_effective >= r.backtest.min_events]
    qs = fdr_adjust([r.backtest.p_value for r in enough])
    q_of = {(r.report_page, r.market_page): q for r, q in zip(enough, qs, strict=True)}
    return [_lookup(r, claims, q_of.get((r.report_page, r.market_page))) for r in results]


def _lookup(r: LookupResult, claims: list[Claim], q: float | None) -> Lookup:
    """A label is clear only under the rule claims are graded by: the whole range on one side of a
    normal day, and still significant after the adjustment."""
    b = r.backtest
    lo, hi = _f(b.ci_lo), _f(b.ci_hi)
    verdict: Literal["bigger", "smaller", "too_close", "too_few"] = "too_close"
    if q is None or lo is None or hi is None:
        verdict = "too_few"
    elif lo > 0 and q < FDR_LEVEL:
        verdict = "bigger"
    elif hi < 0 and q < FDR_LEVEL:
        verdict = "smaller"
    return Lookup(
        report=r.report_page,
        market=r.market_page,
        event_type=r.event_type,
        symbol=r.symbol,
        window_days=b.window_days,
        n_counted=b.n_effective,
        n_bigger=r.n_bigger,
        n_up=r.n_up,
        ordinary_up=r.ordinary_up,
        n_ordinary=r.n_ordinary,
        mean=_f(b.mean),
        ci_lo=lo,
        ci_hi=hi,
        p_value=b.p_value,
        q_value=q,
        verdict=verdict,
        n_no_history=b.n_no_history,
        next_date=r.next_date,
        events=[
            LookupEvent(
                event_id=e.event_id,
                date=e.event_date,
                move=e.move,
                size_rank=e.size_rank,
                shared_with=e.shared_with,
            )
            for e in r.events
        ],
        claim_ids=sorted(
            c.id
            for c in claims
            if c.event_type == r.event_type and c.instrument.members == [r.symbol]
        ),
        chances=[ChancePoint(events=n, chance=p) for n, p in chance_ladder(b)],
    )


def build_previews(results: list[PreviewResult], lookups: list[Lookup]) -> list[Preview]:
    """Each answer, with its p-value adjusted for every question the page can answer. One that a
    lookup page also answers keeps that page's adjustment, so the two always agree."""
    enough = [r for r in results if r.backtest.n_effective >= r.backtest.min_events]
    qs = fdr_adjust([r.backtest.p_value for r in enough])
    q_of = {id(r): q for r, q in zip(enough, qs, strict=True)}
    return [_preview(r, q_of.get(id(r)), len(enough), lookups) for r in results]


def _preview(r: PreviewResult, q: float | None, checked: int, lookups: list[Lookup]) -> Preview:
    b = r.backtest
    if (r.end_offset, r.measure, r.baseline) == (END_OFFSET, "abs_excess_return", "constant_mean"):
        pages = [x for x in lookups if (x.event_type, x.symbol) == (r.event_type, r.symbol)]
        if pages:
            q, checked = pages[0].q_value, len(lookups)
    lo, hi = _f(b.ci_lo), _f(b.ci_hi)
    verdict: Literal["above", "below", "too_close", "too_few"] = "too_close"
    if q is None or lo is None or hi is None:
        verdict = "too_few"
    elif lo > 0 and q < FDR_LEVEL:
        verdict = "above"
    elif hi < 0 and q < FDR_LEVEL:
        verdict = "below"
    return Preview(
        event_type=r.event_type,
        symbol=r.symbol,
        end_offset=r.end_offset,
        measure=r.measure,
        baseline=r.baseline,
        n_counted=b.n_effective,
        n_over=r.n_over,
        n_under=r.n_under,
        typical=r.typical,
        n_shared=b.n_scheduled_overlap,
        n_no_history=b.n_no_history,
        since=min((e.event_date for e in b.events), default=None),
        next_date=r.next_date,
        mean=_f(b.mean),
        ci_lo=lo,
        ci_hi=hi,
        p_value=b.p_value,
        q_value=q,
        checked=checked,
        verdict=verdict,
        levels=r.levels,
        chance=ClearChanceOut(**asdict(r.chance)) if r.chance else None,
    )


def _event_types() -> list[EventTypeInfo]:
    return [EventTypeInfo(name=t.name, definition=t.definition) for t in EXTRACTABLE] + [
        EventTypeInfo(name=NONE, definition="None of the above. Use this whenever unsure.")
    ]


def build_labeling(
    store: Path = Path("events"),
    gold_path: Path = GOLD_FILE,
    companies: Path = COMPANIES_FILE,
    n: int = 60,
    extra: list[LabelCandidate] | None = None,
) -> Labeling:
    """Recent unlabeled headlines to label, and the labeler's accuracy once people have labeled."""
    gold_rows: list[GoldRow] = []
    accuracy: LabelerAccuracy | None = None
    if gold_path.exists():
        try:
            gold_rows, sha = load_gold(gold_path)
            if companies.exists():
                rules = RulesExtractor.load(companies)
                with tempfile.TemporaryDirectory() as cache:  # rules are deterministic: no cache
                    report = evaluate_gold(gold_rows, sha, rules, Path(cache), rules.model_id)
                accuracy = LabelerAccuracy(
                    extractor_version=report.extractor_version,
                    gold_sha256=report.gold_sha256,
                    n_scored=report.n_scored,
                    type_accuracy=report.type_accuracy,
                    entity_precision=report.entity_precision,
                    entity_recall=report.entity_recall,
                    low_confidence_rate=report.low_confidence_rate,
                    n_positive=report.n_positive,
                    majority_baseline=report.majority_baseline,
                    event_recall=report.event_recall,
                    event_precision=report.event_precision,
                    measurable=report.measurable,
                )
        except (GoldError, ExtractionError):
            gold_rows, accuracy = [], None
    done = {(g.source, g.title) for g in gold_rows}
    seen: set[tuple[str, str]] = set()
    candidates: list[LabelCandidate] = []
    records = balanced(
        sorted(load_records(store), key=lambda r: (r.published_at, r.headline_id), reverse=True),
        lambda r: r.event_type != NONE,
    )
    for r in records:
        key = (r.source, r.title)
        # Filing events take their type from the filing's item number: there is nothing to label.
        if r.source == FILINGS_SOURCE or key in done or key in seen:
            continue
        seen.add(key)
        candidates.append(
            LabelCandidate(
                headline_id=r.headline_id,
                title=r.title,
                source=r.source,
                url=r.url,
                published_at=r.published_at,
            )
        )
        if len(candidates) == n:
            break
    # Then current general news, so the labeler's accuracy is measured on it before it is trusted.
    for c in extra or []:
        key = (c.source, c.title)
        if len(candidates) >= n or key in done or key in seen:
            continue
        seen.add(key)
        candidates.append(c)
    return Labeling(
        candidates=candidates,
        event_types=_event_types(),
        gold_rows=len(gold_rows),
        gold=[
            GoldLabel(
                title=g.title,
                source=g.source,
                expected_type=g.expected_type,
                expected_entities=list(g.expected_entities),
            )
            for g in gold_rows
        ],
        accuracy=accuracy,
    )


def _f(x: float) -> float | None:
    return None if math.isnan(x) or math.isinf(x) else x


def _horizon(h: HorizonStat) -> HorizonOut:
    return HorizonOut(
        label=h.label,
        n_days=h.n_days,
        n_events=h.n_events,
        mean=_f(h.mean),
        ci_lo=_f(h.lo),
        ci_hi=_f(h.hi),
        note=h.note,
    )


def _backtest(r: BacktestReport, horizons: list[HorizonStat] | None = None) -> Backtest:
    return Backtest(
        claim_id=r.claim_id,
        statement=r.statement,
        instrument=r.instrument,
        baseline=r.baseline,
        measure=r.measure,
        expected_sign="positive" if r.expected_sign == "positive" else "negative",
        window_days=r.window_days,
        data_synthetic=r.data_synthetic,
        as_of=r.as_of,
        n_matched=r.n_matched,
        n_no_history=r.n_no_history,
        n_scheduled_overlap=r.n_scheduled_overlap,
        n_overlap_collapsed=r.n_overlap_collapsed,
        n_effective=r.n_effective,
        min_events=r.min_events,
        mean=_f(r.mean),
        ci_lo=_f(r.ci_lo),
        ci_hi=_f(r.ci_hi),
        p_value=r.p_value,
        verdict=r.verdict,
        events=[
            EventStatOut(event_id=e.event_id, event_date=e.event_date, car=e.car, value=e.value)
            for e in r.events
        ],
        horizons=[_horizon(h) for h in horizons or []],
        priced_in=_priced_in(r.priced_in) if r.priced_in else None,
        clear_chance=_clear_chance(r),
    )


def _clear_chance(r: BacktestReport) -> ClearChanceOut | None:
    c = report_chance(r)
    return ClearChanceOut(**asdict(c)) if c else None


def _score(claim: Claim, row: ScoreboardClaim | None) -> SimpleScoreOut | None:
    """From the scoreboard's own fixed sample, so the score counts exactly the verdict's events."""
    if row is None or claim.measure != "abs_excess_return" or row.placebo:
        return None
    c = cut_offs(row.min_events)
    done = row.effective_events >= row.min_events
    return SimpleScoreOut(
        needed=row.min_events,
        counted=row.effective_events,
        hits=row.hits,
        called_it=c.called_it,
        busted=c.busted,
        luck=c.luck,
        result=score_result(row.hits, row.min_events) if done else None,
    )


def _priced_in(p: PricedIn) -> PricedInOut:
    return PricedInOut(
        pre_days=p.pre_days,
        n_events=p.n_events,
        mean=_f(p.mean),
        ci_lo=_f(p.lo),
        ci_hi=_f(p.hi),
        event_mean=_f(p.event_mean),
        share_before=_f(p.share_before) if p.share_before is not None else None,
        verdict=p.verdict,
    )


# Calendar-day estimates of each check-in horizon, for showing when it will be measurable.
CHECKIN_CALENDAR_DAYS = {
    "1 week": 7,
    "1 month": 30,
    "6 months": 182,
    "1 year": 365,
    "5 years": 1826,
}


def _checkins(pred: Prediction, data: MarketData) -> list[CheckIn]:
    """A frozen prediction's statistic at each check-in horizon, once the data reaches it."""
    own = _own_calendar(data, pred)
    day0 = own.day_index(pred.event_date)
    baseline: Baseline = "factor_only" if pred.baseline == "factor_only" else "constant_mean"
    measure: Measure = (
        "abs_excess_return" if pred.measure == "abs_excess_return" else "abnormal_return"
    )
    out: list[CheckIn] = []
    for label, n in HORIZONS:
        due = pred.event_date + timedelta(days=CHECKIN_CALENDAR_DAYS[label])
        value: float | None = None
        rankable = not (measure == "abs_excess_return" and n > MAX_RANK_DAYS)
        if day0 is not None and day0 + n - 1 < len(own.dates) and rankable:
            try:
                y = own.instrument_series(pred.instrument.symbol, pred.instrument.basket)
                x = own.factor_matrix(pred.factor.split("+")) if baseline == "factor_only" else None
                drop = contaminated_days(own, pred.event_type, pred.window.end_offset)
                if has_history(len(own.dates), day0, n - 1, drop):
                    value = _f(compute_stat(y, x, day0, n - 1, baseline, measure, drop)[1])
            except DataError:
                value = None
        out.append(CheckIn(label=label, due=due, value=value))
    return out


def _chart(w: WindowPath) -> Chart:
    return Chart(
        days=w.days,
        mean=w.mean,
        lo=w.lo,
        hi=w.hi,
        n_events=w.n_events,
        event_window_end=w.event_window_end,
        estimation_end=w.estimation_end,
    )


def _own_calendar(data: MarketData, pred: Prediction) -> MarketData:
    """The prediction's own trading calendar, or the shared one if its prices are not cached."""
    try:
        return data.restrict(prediction_symbols(pred))
    except DataError:
        return data


def _forward_log(
    claim: Claim, data: MarketData, predictions_root: Path, outcomes_root: Path
) -> list[ForwardRow]:
    mine = [o for p in outcome_files(outcomes_root) if (o := load_outcome(p)).claim_id == claim.id]
    effective = effective_outcomes(mine)[0]
    sample = verdict_sample(effective, claim.success.min_forward_events)
    counted = {o.event_id for o in sample}
    later = {o.event_id for o in effective} - counted
    # A counted event shows the outcome that counted, which may correct an earlier one.
    graded = {o.event_id: o for o in [*(o for o in mine if o.corrects is None), *sample]}
    rows: list[ForwardRow] = []
    for path in prediction_files(predictions_root):
        pred = load_prediction(path)
        if pred.claim_id != claim.id:
            continue
        outcome = graded.get(pred.event_id)
        if outcome is not None:
            status: Literal["open", "closed", "graded"] = "graded"
        elif window_closed(_own_calendar(data, pred), pred.event_date, pred.window.end_offset):
            status = "closed"
        else:
            status = "open"
        left_out: LeftOut | None = None
        if outcome is not None and pred.event_id not in counted:
            left_out = (
                "other_news"
                if outcome.scheduled_overlap
                else "after_sample"
                if pred.event_id in later
                else "same_days"
            )
        proof = "present" if path.with_name(path.name + ".ots").exists() else "none"
        rows.append(
            ForwardRow(
                event_id=pred.event_id,
                event_date=pred.event_date,
                created_at=pred.created_at,
                sha256=pred.sha256,
                status=status,
                hit=outcome.hit if outcome else None,
                value=outcome.value if outcome else None,
                counted=pred.event_id in counted,
                left_out=left_out,
                proof=proof,
                checkins=_checkins(pred, data),
            )
        )
    return sorted(rows, key=lambda r: (r.event_date, r.event_id))


def build_report(
    item: SiteClaim,
    row: ScoreboardClaim | None,
    meta: SiteMeta,
    sources: list[ReportSource],
    day: date,
    commit: str,
) -> Report | None:
    """A registered claim's numbers as a report. Everything in it was worked out elsewhere."""
    c = item.claim
    if c.registered_at_utc is None or item.status == "Draft":
        return None
    b, s = item.backtest, item.score
    done = [f for f in item.forward_log if f.status != "open"]
    counted = [f for f in done if f.counted]
    return Report(
        claim_id=c.id,
        claim_version=c.version,
        statement=" ".join(c.statement.split()),
        registered_by=c.registered_by,
        registered_at=c.registered_at_utc,
        date=day,
        commit=commit,
        data_as_of=meta.data_as_of,
        data_synthetic=meta.data_synthetic,
        rules_version=meta.rules_version,
        engine_version=meta.engine_version,
        superseded_by=item.superseded_by,
        status=item.status,
        needed=c.success.min_forward_events,
        counted=len(counted),
        hits=sum(f.hit is True for f in counted),
        mean=rounded(row.mean) if row else None,
        ci_lo=rounded(row.ci_lo) if row else None,
        ci_hi=rounded(row.ci_hi) if row else None,
        p_value=rounded(row.p_value) if row else None,
        q_value=rounded(row.q_value) if row else None,
        called_it=s.called_it if s else None,
        busted=s.busted if s else None,
        luck=rounded(s.luck) if s else None,
        result=s.result if s else None,
        events=[
            ReportEvent(
                event_id=f.event_id,
                date=f.event_date,
                locked_at=f.created_at,
                prediction_sha256=f.sha256,
                hit=f.hit,
                value=rounded(f.value),
                counted=f.counted,
                left_out=f.left_out,
            )
            for f in done
        ],
        history=ReportHistory(
            n_matched=b.n_matched,
            n_no_history=b.n_no_history,
            n_scheduled_overlap=b.n_scheduled_overlap,
            n_overlap_collapsed=b.n_overlap_collapsed,
            n_effective=b.n_effective,
            mean=rounded(b.mean),
            ci_lo=rounded(b.ci_lo),
            ci_hi=rounded(b.ci_hi),
            p_value=round(b.p_value, DIGITS),
            events=[(e.event_date, round(e.value, DIGITS)) for e in b.events],
        )
        if b
        else None,
        sources=sources,
    )


def build_reports(site: SiteData, config: Config | None, day: date, commit: str) -> list[Report]:
    """Every registered claim's report as of now."""
    rows = {r.claim_id: r for r in site.scoreboard.claims}
    made = [
        build_report(c, rows.get(c.claim.id), site.meta, sources_for(c.claim, config), day, commit)
        for c in site.claims
    ]
    return [r for r in made if r is not None]


def with_reports(
    site: SiteData, root: Path, config: Config | None, day: date, commit: str
) -> SiteData:
    """Attach what has been saved, or the numbers as they are now where nothing has been."""
    now = {r.claim_id: r for r in build_reports(site, config, day, commit)}
    claims: list[SiteClaim] = []
    for c in site.claims:
        refs = report_refs(root, c.claim.id)
        unsaved = None if refs else now.get(c.claim.id)
        claims.append(c.model_copy(update={"reports": refs, "unsaved_report": unsaved}))
    return site.model_copy(update={"claims": claims})


def _stamp(value: object) -> str | None:
    return value.isoformat() if isinstance(value, datetime) else None


def _challenges(directory: Path | None) -> dict[str, list[ChallengeOut]]:
    out: dict[str, list[ChallengeOut]] = {}
    for path in lane_files(directory) if directory and directory.exists() else []:
        c = load_challenge(path)
        out.setdefault(c.claim, []).append(
            ChallengeOut(
                id=c.id,
                aspect=c.aspect,
                argument=c.argument.strip(),
                evidence=[EvidenceOut(kind=e.kind, ref=e.ref, note=e.note) for e in c.evidence],
                submitted_by=c.submitted_by,
                submitted_at=_stamp(c.submitted_at),
            )
        )
    return out


def _replications(directory: Path | None, results: Path | None) -> dict[str, list[ReplicationOut]]:
    out: dict[str, list[ReplicationOut]] = {}
    for path in lane_files(directory) if directory and directory.exists() else []:
        r = load_replication(path)
        file = result_path(results, r.id) if results else None
        result = None
        if file is not None and file.exists():
            x = load_result(file)  # verifies the hash: a hand-edited result fails the export
            result = ReplicationResultOut(
                n_matched=x.n_matched,
                n_effective=x.n_effective,
                min_events=x.min_events,
                mean=x.mean,
                ci_lo=x.ci_lo,
                ci_hi=x.ci_hi,
                p_value=x.p_value,
                verdict=x.verdict,
                as_of=x.as_of,
                data_synthetic=x.data_synthetic,
            )
        out.setdefault(r.claim, []).append(
            ReplicationOut(
                id=r.id,
                rationale=r.rationale.strip(),
                changes=describe_changes(r.changes),
                submitted_by=r.submitted_by,
                submitted_at=_stamp(r.submitted_at),
                result=result,
            )
        )
    return out


def build_site_data(
    claims: list[tuple[Claim, str]],
    data: MarketData,
    predictions_root: Path,
    outcomes_root: Path,
    challenges_dir: Path | None = None,
    replications_dir: Path | None = None,
    results_dir: Path | None = None,
    labeling: Labeling | None = None,
    store: Path | None = None,
    today: date | None = None,
    headlines: list[LiveHeadline] | None = None,
    community: Community | None = None,
    relations: list[Relation] | None = None,
    jobs: list[JobStatus] | None = None,
) -> SiteData:
    """``claims`` pairs each claim with its raw YAML text (shown on the claim page)."""
    board = Scoreboard.model_validate(build_scoreboard([c for c, _ in claims], outcomes_root))
    row_of = {row.claim_id: row for row in board.claims}
    status_of = {cid: row.status for cid, row in row_of.items()}

    challenges_by_claim = _challenges(challenges_dir)
    replications_by_claim = _replications(replications_dir, results_dir)
    site_claims: list[SiteClaim] = []
    stat_values: dict[tuple[str, str], float] = {}
    event_to_claims: dict[str, list[str]] = {}

    replaced = superseded_ids([c for c, _ in claims])
    links = relations or []
    responses_to: dict[str, list[ResponseOut]] = {}
    for c, _ in sorted(claims, key=lambda p: p[0].id):
        if c.responds_to is not None:
            responses_to.setdefault(c.responds_to.claim, []).append(
                ResponseOut(
                    claim_id=c.id,
                    stance=c.responds_to.stance,
                    statement=" ".join(c.statement.split()),
                )
            )
    latest = {c.id.rsplit("_v", 1)[0]: c.id for c, _ in sorted(claims, key=lambda p: p[0].version)}

    for claim, text in sorted(claims, key=lambda p: p[0].id):
        backtest: Backtest | None = None
        chart: Chart | None = None
        error: str | None = None
        missing = [s for s in claim.symbols if s not in data.returns]
        try:
            if missing:
                # Said plainly, without server paths: this text is published on the website.
                raise DataError(f"No price data for {', '.join(missing)} in this dataset.")
            report = run_backtest(claim, data)
            backtest = _backtest(report, horizon_profile(claim, data))
            path = mean_window_path(claim, data, report.events)
            chart = _chart(path) if path else None
            for e in report.events:
                stat_values[(claim.id, e.event_id)] = e.value
        except DataError as exc:
            error = str(exc).replace(str(data.root), "the data")
        if claim.id in replaced:
            newer = latest[claim.id.rsplit("_v", 1)[0]]
            error = f"Superseded by {newer}; it keeps its record but collects no new evidence. " + (
                error or ""
            )

        ids = matching_events(claim, data)["event_id"].to_list()
        for event_id in ids:
            event_to_claims.setdefault(event_id, []).append(claim.id)

        site_claims.append(
            SiteClaim(
                claim=claim,
                yaml=text,
                status=status_of.get(  # type: ignore[arg-type]
                    # A superseded claim is off the scoreboard but keeps its registered status.
                    claim.id,
                    "Proposed" if claim.registered_at_utc is not None else "Draft",
                ),
                backtest=backtest,
                backtest_error=error,
                chart=chart,
                forward_log=_forward_log(claim, data, predictions_root, outcomes_root),
                event_ids=ids,
                challenges=challenges_by_claim.get(claim.id, []),
                replications=replications_by_claim.get(claim.id, []),
                superseded_by=latest[claim.id.rsplit("_v", 1)[0]] if claim.id in replaced else None,
                idea=idea_key(claim),
                responses=responses_to.get(claim.id, []),
                relation_source=(
                    supporting(
                        links, claim.trigger_entities, claim.instrument.members, claim.relation
                    )
                    if claim.relation
                    else None
                ),
                score=_score(claim, row_of.get(claim.id)),
                reports=[],
                unsaved_report=None,
            )
        )

    events: list[SiteEvent] = []
    ev = data.events
    for event_id in ev["event_id"].unique(maintain_order=True).to_list():
        rows = ev.filter(ev["event_id"] == event_id)
        first = rows.row(0, named=True)
        fired = sorted(set(event_to_claims.get(event_id, [])))
        if not fired:
            continue  # the site only shows events that some claim is about
        events.append(
            SiteEvent(
                event_id=event_id,
                event_type=first["event_type"],
                entities=sorted(set(rows["entity"].to_list())),
                date=first["date"],
                scheduled=bool(first["scheduled"]),
                source=first["source"],
                claims=[
                    EventClaimStat(
                        claim_id=cid,
                        effective=(cid, event_id) in stat_values,
                        value=stat_values.get((cid, event_id)),
                    )
                    for cid in fired
                ],
            )
        )

    news, upcoming = build_news(data, event_to_claims, store, today)
    lookups = build_lookups(
        look_up_all(data, today or data.as_of),
        [c for c, _ in claims if c.id not in replaced],
    )
    return SiteData(
        schema_version=1,
        meta=SiteMeta(
            repo=REPO,
            engine_version=engine_version(),
            rules_version=RULES_VERSION,
            data_synthetic=data.synthetic,
            data_as_of=data.as_of,
            priced_symbols=sorted(data.returns),
            jobs=jobs or [],
        ),
        claims=site_claims,
        events=sorted(events, key=lambda e: (e.date, e.event_id)),
        scoreboard=board,
        labeling=labeling
        or Labeling(candidates=[], event_types=_event_types(), gold_rows=0, gold=[], accuracy=None),
        taxonomy=build_taxonomy(data),
        news=news,
        upcoming=upcoming,
        headlines=headlines or [],
        community=community or EMPTY_COMMUNITY,
        icons=EMPTY_ICONS,
        relations=links,
        lookups=lookups,
        previews=build_previews(preview_all(data, today or data.as_of), lookups),
    )


# --- icons ----------------------------------------------------------------------------------------


def site_symbols(site: SiteData) -> set[str]:
    """Every ticker or entity the site may draw a logo for."""
    out: set[str] = set()
    for c in site.claims:
        out.add(c.claim.instrument.symbol)
        out.update(c.claim.trigger_entities)
    for e in site.events:
        out.update(e.entities)
    for s in [*site.news, *site.upcoming]:
        out.update(s.entities)
    for h in site.headlines:
        out.update(h.entities)
    out.discard("NONE")
    return out


def site_people(site: SiteData) -> set[str]:
    out = {c.claim.registered_by for c in site.claims}
    for c in site.claims:
        out.update(ch.submitted_by for ch in c.challenges)
        out.update(r.submitted_by for r in c.replications)
    out.update(q.author for q in site.community.questions if q.author)
    return out


def outlet(domain: str) -> str:
    return domain.lower().removeprefix("www.")


def with_icons(
    site: SiteData, domains: dict[str, str], symbols: dict[str, str], people: dict[str, str]
) -> SiteData:
    """Attach the icons, and leave out headlines whose outlet has no icon (no stand-in letters)."""
    icons = SiteIcons(
        domains={d: f"icons/{f}" for d, f in domains.items()},
        symbols={s: f"icons/{f}" for s, f in symbols.items()},
        people={h: f"icons/{f}" for h, f in people.items()},
    )
    kept = [h for h in site.headlines if outlet(h.domain) in icons.domains]
    return site.model_copy(update={"icons": icons, "headlines": kept})
