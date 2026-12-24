"""Command line for the Spillover engine (``spillover --help`` lists every command)."""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

import typer

from spillover.company_names import fetch_companies, write_companies
from spillover.data import DataError, load_market_data
from spillover.eventstore import EVENTS_DIR, StoreError
from spillover.eventstudy import (
    fdr_adjust,
    run_backtest,
)
from spillover.extractor import AnthropicLlm, ExtractionError, Llm
from spillover.fixtures_gen import generate
from spillover.frozen import FrozenError, check_frozen
from spillover.gold import (
    CANDIDATES_FILE,
    GOLD_FILE,
    MIN_POSITIVES,
    GoldError,
    evaluate_gold,
    load_gold,
    write_candidates,
)
from spillover.health import JOBS, PICKS_JOB, check_jobs, github_get, issue_body
from spillover.ideas import same_idea
from spillover.ingest.config import Config, ConfigError, load_config
from spillover.ingest.discussions import DiscussionsError, fetch_discussions
from spillover.ingest.filings import ITEMS as FILING_ITEMS
from spillover.ingest.filings import FilingsError, run_filings
from spillover.ingest.fomc import FomcParseError
from spillover.ingest.gdelt import CACHE_FILE as GDELT_CACHE
from spillover.ingest.gdelt import GdeltError, GdeltHeadline
from spillover.ingest.gdelt import fetch_headlines as fetch_gdelt
from spillover.ingest.gdelt import load_cache as load_gdelt_cache
from spillover.ingest.gdelt import save_cache as save_gdelt_cache
from spillover.ingest.gkg import fetch_recent as fetch_gkg
from spillover.ingest.headline_run import HeadlineSummary, run_headlines
from spillover.ingest.headlines import FeedError
from spillover.ingest.http import (
    FetchError,
    http_get,
    http_get_bytes,
    http_post_json,
    redact,
    sec_fetcher,
)
from spillover.ingest.hyperliquid import HyperliquidError
from spillover.ingest.icons import ICON_DIR
from spillover.ingest.icons import resolve as resolve_icons
from spillover.ingest.outlet_feeds import fetch_outlet_headlines
from spillover.ingest.outlet_feeds import merge as merge_headlines
from spillover.ingest.outlets import trusted as trusted_outlets
from spillover.ingest.prices import PriceError
from spillover.ingest.store import IngestError, build_cache
from spillover.lanes import (
    apply_changes,
    check_target,
    lane_files,
    load_challenge,
    load_replication,
)
from spillover.ledger import LedgerError, predict, verify_ledger
from spillover.minutes import (
    MINUTES_DIR,
    MinuteError,
    collect_hyperliquid,
    coverage,
    files_for,
)
from spillover.models import (
    Claim,
    ClaimError,
    claim_files,
    claim_json_schema,
    load_claim,
    superseded_ids,
)
from spillover.picks import PICKS_DIR, Ask, PicksError, backup, close_days, database
from spillover.placebo import placebo_rejection_rate
from spillover.placebo_events import PLACEBO_DIR, ensure_future_draws
from spillover.pr_bot import BotError, make_request
from spillover.pr_bot import run as run_pr_bot
from spillover.register import register_claims, stamp_challenges, stamp_replications
from spillover.relations import RelationError, load_relations, supporting
from spillover.replicate import RESULTS_DIR, run_pending
from spillover.report import format_report
from spillover.reports import REPORTS_DIR, ReportError, save_report, verify_reports
from spillover.rules_extractor import COMPANIES_FILE, RulesExtractor
from spillover.scoreboard import build_scoreboard
from spillover.scoring import ScoreError, grade_all, verify_outcomes
from spillover.site_export import (
    Community,
    JobStatus,
    LiveHeadline,
    SiteData,
    build_labeling,
    build_reports,
    build_site_data,
    community_from,
    headline_candidates,
    label_headlines,
    outlet,
    site_json_schema,
    site_people,
    site_symbols,
    with_icons,
    with_reports,
)
from spillover.stamp import StampError, ots_binary, stamp_new, upgrade_pending

app = typer.Typer(
    add_completion=False,
    no_args_is_help=True,
    help="Spillover: write the claim, freeze the call, let the market grade it.",
)

DEFAULT_CLAIMS = Path("claims")
DEFAULT_DATA = Path("fixtures/synthetic")
DEFAULT_SCHEMA = Path("schemas/claim.schema.json")
DEFAULT_SITE_SCHEMA = Path("schemas/site.schema.json")
DEFAULT_SITE_OUT = Path("web/public/data")
DEFAULT_PREDICTIONS = Path("predictions")
DEFAULT_OUTCOMES = Path("outcomes")
DEFAULT_SCOREBOARD = Path("scoreboard/scoreboard.json")

PredictionsOpt = Annotated[
    Path, typer.Option("--predictions", help="Directory holding the prediction ledger.")
]
OutcomesOpt = Annotated[
    Path, typer.Option("--outcomes", help="Directory holding graded outcome records.")
]
ReportsOpt = Annotated[Path, typer.Option("--reports", help="Directory holding saved reports.")]
NowOpt = Annotated[
    str | None, typer.Option("--now", help="Override the current time (ISO 8601, for tests).")
]


def _now(value: str | None) -> datetime:
    if value is None:
        return datetime.now(UTC)
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise typer.BadParameter("--now needs a timezone, e.g. 2026-01-02T12:00:00Z")
    return parsed


DataOpt = Annotated[
    Path,
    typer.Option(
        "--data",
        envvar="SPILLOVER_DATA",
        help="Directory with prices.parquet and events.parquet (env: SPILLOVER_DATA).",
    ),
]


def _fail(message: str) -> typer.Exit:
    typer.echo(message, err=True)
    line = github_error_line(message)
    if line:
        typer.echo(line)
    return typer.Exit(code=1)


def github_error_line(message: str) -> str | None:
    """On GitHub Actions, the failure as an error annotation for the run's summary page.

    Run logs need a login to read; annotations are visible to anyone who can see the run, so the
    reason a scheduled job failed is one click away. The text is redacted like everything else.
    Returns None outside GitHub Actions.
    """
    import os

    if os.environ.get("GITHUB_ACTIONS") != "true":
        return None
    text = redact(message).replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return f"::error title=spillover::{text}"


def _sources() -> Config | None:
    """Where the published numbers come from, for naming in reports."""
    path = Path("data/sources.ci.toml")
    return load_config(path) if path.exists() else None


def _inspect(path: Path, claims: dict[str, Claim]) -> tuple[str, str | None]:
    """(id, problem) for one claim, challenge or replication; raises ClaimError if unreadable."""
    kind = path.parent.name
    if kind == "challenges":
        challenge = load_challenge(path)
        return challenge.id, check_target(claims.get(challenge.claim), challenge.claim)
    if kind == "replications":
        rep = load_replication(path)
        problem = check_target(claims.get(rep.claim), rep.claim)
        if problem is None:
            apply_changes(claims[rep.claim], rep.changes)  # the changed claim must be valid too
        return rep.id, problem
    return load_claim(path).id, None


@app.command()
def validate(
    paths: Annotated[
        list[Path] | None,
        typer.Argument(help="Claim, challenge or replication files (default: all of them)."),
    ] = None,
    claims_dir: Annotated[
        Path, typer.Option(help="Where target claims are looked up.")
    ] = DEFAULT_CLAIMS,
) -> None:
    """Validate claims, challenges and replications (a file's kind follows its folder)."""
    files = paths or [
        *claim_files(DEFAULT_CLAIMS),
        *lane_files(Path("challenges")),
        *lane_files(Path("replications")),
    ]
    claims = {c.id: c for c in (load_claim(p) for p in claim_files(claims_dir))}
    failures = 0
    for path in files:
        try:
            ident, problem = _inspect(path, claims)
        except ClaimError as exc:  # LaneError is a ClaimError
            failures += 1
            typer.echo(str(exc), err=True)
            continue
        if path.stem != ident:
            failures += 1
            typer.echo(f"{path}: file name must match the id ({ident}.yaml)", err=True)
        elif problem is not None:
            failures += 1
            typer.echo(f"{path}: {problem}", err=True)
        else:
            typer.echo(f"ok  {ident}")
    # The reviewed second-order links must load; a claim relying on an unlisted link is allowed
    # (reviewers check it in the pull request) but is pointed out.
    try:
        links = load_relations()
    except RelationError as exc:
        failures += 1
        typer.echo(str(exc), err=True)
        links = []
    replaced = superseded_ids(claims.values())
    for c in claims.values():
        twin = None if c.id in replaced else same_idea(c, claims.values())
        if twin is not None:
            failures += 1
            typer.echo(
                f"{c.id}: {twin.id} already tests this idea. Up and down are two sides of one "
                "claim, so one is enough.",
                err=True,
            )
        if c.relation and not supporting(
            links, c.trigger_entities, c.instrument.members, c.relation
        ):
            typer.echo(
                f"note: {c.id} relies on a {c.relation} link that is not in labels/relations.csv"
            )
    if failures:
        raise _fail(f"{failures} file(s) failed validation")
    typer.echo(f"{len(files)} file(s) valid")


@app.command()
def schema(
    out: Annotated[
        Path, typer.Option(help="Where to write the claim JSON Schema.")
    ] = DEFAULT_SCHEMA,
    site_out: Annotated[
        Path, typer.Option(help="Where to write the site-data JSON Schema.")
    ] = DEFAULT_SITE_SCHEMA,
    check: Annotated[bool, typer.Option(help="Fail if a file on disk is out of date.")] = False,
) -> None:
    """Generate (or check) the JSON Schemas for claims and for the website's data."""
    targets = {
        out: json.dumps(claim_json_schema(), indent=2, sort_keys=True) + "\n",
        site_out: json.dumps(site_json_schema(), indent=2, sort_keys=True) + "\n",
    }
    for path, text in targets.items():
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                raise _fail(f"{path} is out of date; run `uv run spillover schema` and commit it")
            typer.echo(f"{path} is up to date")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
            typer.echo(f"wrote {path}")


def attach_icons(site: SiteData, public: Path) -> SiteData:
    """Fetch (or reuse) real icons, copy them next to the site, and attach the manifest."""
    found = resolve_icons(
        domains={outlet(h.domain) for h in site.headlines},
        symbols=site_symbols(site),
        handles=site_people(site),
        get_bytes=lambda url, limit: http_get_bytes(url, limit, timeout=20.0),
        get_text=http_get,
        now=datetime.now(UTC),
    )
    public.mkdir(parents=True, exist_ok=True)
    for name in {*found.domains.values(), *found.symbols.values(), *found.people.values()}:
        shutil.copyfile(ICON_DIR / name, public / name)
    before = len(site.headlines)
    site = with_icons(site, found.domains, found.symbols, found.people)
    typer.echo(
        f"icons: {len(found.domains)} outlet(s), {len(found.symbols)} company(ies), "
        f"{len(found.people)} person(s); "
        f"{before - len(site.headlines)} headline(s) without one left out"
    )
    return site


@app.command("export-site")
def export_site(
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    data: DataOpt = DEFAULT_DATA,
    predictions: PredictionsOpt = DEFAULT_PREDICTIONS,
    outcomes: OutcomesOpt = DEFAULT_OUTCOMES,
    out: Annotated[Path, typer.Option(help="Output directory for site.json.")] = DEFAULT_SITE_OUT,
    live_headlines: Annotated[
        bool,
        typer.Option(
            "--live-headlines",
            help="Fetch the latest market headlines from GDELT for the News tab (display only).",
        ),
    ] = False,
    icons: Annotated[
        bool,
        typer.Option(
            "--icons",
            help="Fetch real icons for outlets, companies and people, stored with the site.",
        ),
    ] = False,
    discussions: Annotated[
        bool,
        typer.Option(
            "--discussions",
            help="Read questions and comment counts from GitHub Discussions (needs GITHUB_TOKEN).",
        ),
    ] = False,
    health: Annotated[
        bool,
        typer.Option("--health", help="Record when grading and ingestion last succeeded."),
    ] = False,
    reports: ReportsOpt = REPORTS_DIR,
) -> None:
    """Write the single typed JSON file the static website reads (generated, never committed)."""
    jobs: list[JobStatus] = []
    if health:
        try:
            checked = check_jobs(github_get(os.environ.get("GITHUB_TOKEN", "")), datetime.now(UTC))
            jobs = [
                JobStatus(job=j.job, last_success=j.last_success, delayed_after=j.delayed_after)
                for j in checked
            ]
        except FetchError as exc:
            typer.echo(f"warning: job health unknown: {redact(str(exc))[:120]}", err=True)
    community: Community | None = None
    if discussions:
        # Display only, like the news: GitHub being unreachable must never stop the site building.
        try:
            community = community_from(
                fetch_discussions(os.environ.get("GITHUB_TOKEN", "")), datetime.now(UTC)
            )
        except (FetchError, DiscussionsError) as exc:
            typer.echo(f"warning: no questions this build: {redact(str(exc))[:120]}", err=True)
    headlines: list[LiveHeadline] = []
    if live_headlines:
        now = datetime.now(UTC)
        # The outlets' own public feeds first (Bloomberg, WSJ, NYT, FT, The Economist, BBC, ...).
        feeds, failed = fetch_outlet_headlines(http_get, now)
        for outlet_domain, reason in failed:
            typer.echo(f"warning: {outlet_domain} feed skipped ({redact(reason)})", err=True)
        # Then GDELT, kept to the same listed outlets, to top up: its raw 15-minute files first (no
        # rate limit), its search API second (GitHub's shared runner addresses are often limited).
        gdelt: list[GdeltHeadline] = []
        try:
            try:
                gdelt = fetch_gkg(http_get, http_get_bytes)
            except (FetchError, GdeltError) as exc:
                typer.echo(f"warning: GDELT files unavailable ({redact(str(exc))[:80]})", err=True)
                gdelt = fetch_gdelt(http_get)
        except (FetchError, GdeltError) as exc:
            typer.echo(
                f"warning: no GDELT headlines this build ({redact(str(exc))[:80]})", err=True
            )
        fetched = merge_headlines(feeds, gdelt)
        if fetched:
            save_gdelt_cache(fetched, GDELT_CACHE, now)
            headlines = label_headlines(fetched)
        else:
            # News is a nicety: an outage must never stop the site from building. Reuse the
            # previous build's headlines (kept by the workflow's cache) if they are recent.
            cached = trusted_outlets(load_gdelt_cache(GDELT_CACHE, now) or [])
            if cached:
                headlines = label_headlines(cached)
                typer.echo(
                    f"warning: no news sources answered; showing {len(cached)} headline(s) "
                    "from the previous build",
                    err=True,
                )
            else:
                typer.echo("warning: no live headlines this build", err=True)
    try:
        claims = [(load_claim(p), p.read_text(encoding="utf-8")) for p in claim_files(claims_dir)]
        market = load_market_data(data)
        site = build_site_data(
            claims,
            market,
            predictions,
            outcomes,
            challenges_dir=Path("challenges"),
            replications_dir=Path("replications"),
            results_dir=RESULTS_DIR,
            labeling=build_labeling(extra=headline_candidates(headlines)),
            store=EVENTS_DIR,
            # Real data: news runs to today. Synthetic fixtures end in the past, so use their end.
            today=None if market.synthetic else datetime.now(UTC).date(),
            headlines=headlines,
            community=community,
            relations=load_relations(),
            jobs=jobs,
        )
    except (ClaimError, DataError, ScoreError, LedgerError, RelationError) as exc:
        raise _fail(str(exc)) from exc
    if icons:
        site = attach_icons(site, out.parent / "icons")
    out.mkdir(parents=True, exist_ok=True)
    try:
        site = with_reports(site, reports, _sources(), datetime.now(UTC).date(), "")
    except ReportError as exc:
        raise _fail(str(exc)) from exc
    # The saved files go along as they are, so a report's address shows exactly what was saved.
    shutil.rmtree(out / "reports", ignore_errors=True)
    if reports.exists():
        shutil.copytree(reports, out / "reports")
    (out / "site.json").write_text(site.model_dump_json(indent=2) + "\n", encoding="utf-8")
    typer.echo(
        f"wrote {out / 'site.json'}: {len(site.claims)} claim(s), {len(site.events)} event(s)"
        + (" (SYNTHETIC data)" if site.meta.data_synthetic else "")
    )


@app.command("save-reports")
def save_reports_cmd(
    commit: Annotated[str, typer.Option(help="The commit these numbers are made from.")],
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    data: DataOpt = DEFAULT_DATA,
    predictions: PredictionsOpt = DEFAULT_PREDICTIONS,
    outcomes: OutcomesOpt = DEFAULT_OUTCOMES,
    reports: ReportsOpt = REPORTS_DIR,
    now: NowOpt = None,
) -> None:
    """Save each claim's numbers for citing, wherever they changed since its last saved report."""
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise _fail("--commit must be a full 40-character commit id")
    try:
        claims = [(load_claim(p), p.read_text(encoding="utf-8")) for p in claim_files(claims_dir)]
        market = load_market_data(data)
        if market.synthetic:
            raise _fail(f"{data} holds SYNTHETIC data; a report made from it must never be saved")
        site = build_site_data(claims, market, predictions, outcomes)
        made = build_reports(site, _sources(), _now(now).date(), commit)
        saved = [p for r in made if (p := save_report(reports, r)) is not None]
    except (ClaimError, DataError, ScoreError, LedgerError, ReportError) as exc:
        raise _fail(str(exc)) from exc
    for path in saved:
        typer.echo(f"saved {path}")
    typer.echo(f"{len(saved)} report(s) saved, {len(made) - len(saved)} unchanged")


@app.command("verify-reports")
def verify_reports_cmd(reports: ReportsOpt = REPORTS_DIR) -> None:
    """Check that no saved report was edited."""
    n, problems = verify_reports(reports)
    for problem in problems:
        typer.echo(problem, err=True)
    typer.echo(f"{n} report(s) checked")
    if problems:
        raise _fail(f"{len(problems)} problem(s) in saved reports")


@app.command("health")
def health_cmd(
    issue: Annotated[
        Path | None, typer.Option(help="Write an issue body here, only if a job is late.")
    ] = None,
    picks: Annotated[
        bool, typer.Option(envvar="WATCH_PICKS", help="Also watch the daily picks job.")
    ] = False,
) -> None:
    """Say whether grading and ingestion have succeeded recently (reads GitHub Actions)."""
    now = datetime.now(UTC)
    try:
        watch = {**JOBS, **(PICKS_JOB if picks else {})}
        jobs = check_jobs(github_get(os.environ.get("GITHUB_TOKEN", "")), now, watch)
    except FetchError as exc:
        raise _fail(redact(str(exc))) from exc
    for j in jobs:
        last = f"{j.last_success:%Y-%m-%d %H:%M} UTC" if j.last_success else "never"
        typer.echo(f"{j.job}: last success {last}{' (DELAYED)' if j.delayed(now) else ''}")
    late = [j for j in jobs if j.delayed(now)]
    if issue is not None and late:
        issue.write_text(issue_body(late) + "\n", encoding="utf-8")


@app.command("gen-fixtures")
def gen_fixtures(
    out: Annotated[Path, typer.Option(help="Output directory.")] = DEFAULT_DATA,
) -> None:
    """Regenerate the deterministic SYNTHETIC fixtures."""
    generate(out)
    typer.echo(f"wrote synthetic fixtures to {out}")


@app.command("test-claim")
def test_claim(
    claim_path: Annotated[Path, typer.Argument(help="Path to a claim YAML file.")],
    data: DataOpt = DEFAULT_DATA,
    json_out: Annotated[bool, typer.Option("--json", help="Print the report as JSON.")] = False,
) -> None:
    """Feasibility and event-study report for one claim."""
    try:
        claim = load_claim(claim_path)
        report = run_backtest(claim, load_market_data(data))
    except (ClaimError, DataError) as exc:
        raise _fail(str(exc)) from exc
    typer.echo(json.dumps(report.to_dict(), indent=2) if json_out else format_report(report))


@app.command("test-all")
def test_all(
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    data: DataOpt = DEFAULT_DATA,
) -> None:
    """Run every claim and adjust p-values across the set (Benjamini-Hochberg FDR)."""
    try:
        market = load_market_data(data)
        claims = [load_claim(p) for p in claim_files(claims_dir)]
    except (ClaimError, DataError) as exc:
        raise _fail(str(exc)) from exc
    if not claims:
        raise _fail(f"no claims found in {claims_dir}")
    # A claim whose market has no prices in this dataset is listed and skipped, so one unpriced
    # claim does not stop the others from being tested.
    reports, skipped = [], []
    for claim in claims:
        try:
            reports.append(run_backtest(claim, market))
        except DataError as exc:
            skipped.append(f"{claim.id}: {exc}")
    if not reports:
        raise _fail("no claim could be tested on this data:\n" + "\n".join(skipped))
    adjusted = fdr_adjust([r.p_value for r in reports])
    tag = "SYNTHETIC fixtures" if market.synthetic else str(data)
    typer.echo(
        f"Backtests on {tag} (not forward evidence). "
        f"p-values adjusted across {len(reports)} claims.\n"
    )
    typer.echo(f"{'claim':<34}{'n':>4}{'mean':>10}{'p':>9}{'p (FDR)':>10}  result")
    for r, q in zip(reports, adjusted, strict=True):
        short = r.verdict.split(":")[0].split(" (")[0]
        typer.echo(
            f"{r.claim_id:<34}{r.n_effective:>4}{r.mean * 100:>9.2f}%"
            f"{r.p_value:>9.4f}{q:>10.4f}  {short}"
        )
    if skipped:
        typer.echo(f"\nNot tested ({len(skipped)}), no prices in this dataset:")
        for line in skipped:
            typer.echo(f"  {line}")


@app.command("placebo-check")
def placebo_check(
    data: DataOpt = DEFAULT_DATA,
    symbol: Annotated[str, typer.Option(help="Instrument to test.")] = "XLK",
    trials: Annotated[int, typer.Option(help="Random-date trials.")] = 150,
    alpha: Annotated[float, typer.Option(help="Significance level.")] = 0.05,
    limit: Annotated[float, typer.Option(help="Fail above this rejection rate.")] = 0.12,
) -> None:
    """Run the engine on random dates. A rate far above alpha means the engine is broken."""
    try:
        rate = placebo_rejection_rate(load_market_data(data), symbol, n_trials=trials, alpha=alpha)
    except DataError as exc:
        raise _fail(str(exc)) from exc
    typer.echo(
        f"placebo rejection rate on {symbol}: {rate:.1%} (nominal {alpha:.0%}, limit {limit:.0%})"
    )
    if rate > limit:
        raise _fail("PLACEBO FAILED: the engine finds effects on random dates; treat it as broken")


@app.command()
def register(
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    challenges_dir: Annotated[Path, typer.Option(help="Directory of challenges.")] = Path(
        "challenges"
    ),
    replications_dir: Annotated[Path, typer.Option(help="Directory of replications.")] = Path(
        "replications"
    ),
    only: Annotated[
        list[Path] | None,
        typer.Option(
            "--only",
            help="Stamp only these files (repeatable). CI passes exactly what a push added.",
        ),
    ] = None,
    now: NowOpt = None,
) -> None:
    """Stamp draft claims, challenges and replications (run by CI when their PR merges)."""
    when = _now(now)
    try:
        claims = register_claims(claims_dir, when, only)
        challenges = stamp_challenges(challenges_dir, when, only) if challenges_dir.exists() else []
        replications = (
            stamp_replications(replications_dir, when, only) if replications_dir.exists() else []
        )
    except ClaimError as exc:
        raise _fail(str(exc)) from exc
    for path in [*claims, *challenges, *replications]:
        typer.echo(f"registered {path}")
    typer.echo(
        f"{len(claims)} claim(s), {len(challenges)} challenge(s), "
        f"{len(replications)} replication(s) stamped"
    )


@app.command()
def replicate(
    replications_dir: Annotated[Path, typer.Option(help="Replication configs.")] = Path(
        "replications"
    ),
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    results_dir: Annotated[Path, typer.Option(help="Where results are written.")] = RESULTS_DIR,
    data: DataOpt = DEFAULT_DATA,
    allow_synthetic: Annotated[
        bool, typer.Option("--allow-synthetic", help="Run on SYNTHETIC fixtures (tests only).")
    ] = False,
) -> None:
    """Run replications that have no result yet and write their hashed, append-only results."""
    try:
        market = load_market_data(data)
        if market.synthetic and not allow_synthetic:
            raise _fail(
                f"{data} holds SYNTHETIC data; a result written from it would look real. "
                "Pass --allow-synthetic only for tests."
            )
        written, problems = run_pending(replications_dir, claims_dir, results_dir, market)
    except (ClaimError, DataError) as exc:
        raise _fail(str(exc)) from exc
    for path in written:
        typer.echo(f"wrote {path}")
    for problem in problems:
        typer.echo(f"problem: {problem}", err=True)
    typer.echo(f"{len(written)} result(s) written, {len(problems)} problem(s)")
    if problems:
        raise typer.Exit(code=1)


@app.command("predict")
def predict_cmd(
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    data: DataOpt = DEFAULT_DATA,
    predictions: PredictionsOpt = DEFAULT_PREDICTIONS,
    now: NowOpt = None,
) -> None:
    """Freeze a prediction for each qualifying forward event whose window is still open."""
    try:
        claims = [load_claim(p) for p in claim_files(claims_dir)]
        summary = predict(claims, load_market_data(data), predictions, _now(now))
    except (ClaimError, DataError, LedgerError) as exc:
        raise _fail(str(exc)) from exc
    for path in summary.written:
        typer.echo(f"froze {path}")
    typer.echo(
        f"{len(summary.written)} prediction(s) written; skipped: "
        f"{len(summary.skipped_draft_claims)} draft claim(s), "
        f"{summary.skipped_before_registration} event(s) before registration, "
        f"{summary.skipped_window_closed} event(s) with a closed window, "
        f"{summary.skipped_existing} already frozen"
    )
    if summary.skipped_superseded_claims:
        typer.echo(
            "  superseded by a newer registered version (no new predictions): "
            + ", ".join(summary.skipped_superseded_claims)
        )


@app.command("verify-ledger")
def verify_ledger_cmd(predictions: PredictionsOpt = DEFAULT_PREDICTIONS) -> None:
    """Re-derive every prediction hash and report timestamp-proof coverage."""
    results = verify_ledger(predictions)
    bad = [r for r in results if r.problems]
    for r in bad:
        for problem in r.problems:
            typer.echo(f"{r.path}: {problem}", err=True)
    proofs = sum(1 for r in results if r.proof == "present")
    typer.echo(f"{len(results)} prediction(s) checked, {proofs} with a timestamp proof")
    if bad:
        raise _fail(f"{len(bad)} prediction(s) failed verification")


@app.command("check-frozen")
def check_frozen_cmd(
    base: Annotated[str, typer.Argument(help="Base ref the PR targets, e.g. origin/main.")],
) -> None:
    """Fail if a PR edits a registered claim or hand-edits generated outputs."""
    try:
        problems = check_frozen(base)
    except FrozenError as exc:
        raise _fail(str(exc)) from exc
    for problem in problems:
        typer.echo(problem, err=True)
    if problems:
        raise _fail(f"{len(problems)} frozen-file violation(s)")
    typer.echo("no frozen-file violations")


@app.command()
def grade(
    data: DataOpt = DEFAULT_DATA,
    predictions: PredictionsOpt = DEFAULT_PREDICTIONS,
    outcomes: OutcomesOpt = DEFAULT_OUTCOMES,
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    allow_synthetic: Annotated[
        bool,
        typer.Option("--allow-synthetic", help="Grade against SYNTHETIC fixtures (tests only)."),
    ] = False,
    now: NowOpt = None,
) -> None:
    """Grade predictions whose window has closed into append-only outcome records."""
    try:
        market = load_market_data(data)
        if market.synthetic and not allow_synthetic:
            raise _fail(
                f"{data} holds SYNTHETIC data; outcomes graded on it would look like real scores. "
                "Pass --allow-synthetic only for tests."
            )
        replaced = superseded_ids([load_claim(p) for p in claim_files(claims_dir)])
        summary = grade_all(predictions, outcomes, market, _now(now), replaced)
    except (ClaimError, DataError, ScoreError, LedgerError) as exc:
        raise _fail(str(exc)) from exc
    for path in summary.graded:
        typer.echo(f"graded {path}")
    for problem in summary.refused:
        typer.echo(f"refused: {problem}", err=True)
    for note in summary.dropped:
        typer.echo(f"  note: dropped, {note}")
    for note in summary.ungradable[:10]:
        typer.echo(f"  note: not graded, no data: {redact(note)}")
    if len(summary.ungradable) > 10:
        typer.echo(f"  note: ...and {len(summary.ungradable) - 10} more without data")
    if summary.superseded_ungraded:
        typer.echo(
            f"  note: {summary.superseded_ungraded} prediction(s) of superseded claims not gradable"
        )
    typer.echo(
        f"{len(summary.graded)} graded, {summary.still_open} window(s) still open, "
        f"{summary.already_graded} already graded, {len(summary.dropped)} dropped, "
        f"{len(summary.refused)} refused"
    )
    if summary.refused:
        raise typer.Exit(code=1)


@app.command()
def ingest(
    config: Annotated[
        Path, typer.Option("--config", help="Sources file (copy data/sources.example.toml).")
    ] = Path("data/sources.toml"),
) -> None:
    """Fetch prices and events from your configured sources into the local cache."""
    import os

    try:
        cfg = load_config(config)
        summary = build_cache(cfg, http_get, os.environ, datetime.now(UTC).date())
    except (ConfigError, IngestError, PriceError, FetchError, FomcParseError) as exc:
        raise _fail(redact(str(exc))) from exc
    typer.echo(
        f"wrote {summary.out}: {summary.n_days} trading days "
        f"({summary.first} to {summary.last}), series {', '.join(summary.symbols)}, "
        f"{summary.n_events} event(s)"
    )
    for symbol, n in summary.missing_days.items():
        if n:
            typer.echo(
                f"  note: {symbol} did not trade on {n} of those day(s) (its own holidays); "
                "each claim is measured only on the days its own series traded"
            )
    for line in summary.skipped_events:
        typer.echo(f"  note: {line}")
    for symbol, why in sorted(summary.skipped_series.items()):
        # Not fatal: index, calendar and placebo claims carry on; this stock's claims wait.
        typer.echo(f"  warning: {symbol} skipped this run: {why}", err=True)
    typer.echo(f"Use it with: --data {summary.out}   (or export SPILLOVER_DATA={summary.out})")


@app.command("pr-comment")
def pr_comment(
    head_sha: Annotated[str, typer.Option(help="Commit sha of the pull request's head.")],
    head_repo: Annotated[str, typer.Option(help="owner/name of the repository the head lives in.")],
    repo: Annotated[
        str, typer.Option(envvar="GITHUB_REPOSITORY", help="owner/name of this repository.")
    ],
    claims_dir: Annotated[
        Path, typer.Option(help="Trusted claims on the base branch.")
    ] = DEFAULT_CLAIMS,
    data: DataOpt = DEFAULT_DATA,
    dry_run: Annotated[bool, typer.Option(help="Print the comment instead of posting it.")] = False,
) -> None:
    """Post the trusted review comment on a pull request (run by comment.yml, from main)."""
    import os

    token = os.environ.get("GITHUB_TOKEN", "")
    if not token:
        raise _fail("GITHUB_TOKEN is not set")
    try:
        market = load_market_data(data)
    except DataError:
        market = None
    try:
        outcome, body = run_pr_bot(
            make_request(token), repo, head_sha, head_repo, claims_dir, market, dry_run
        )
    except BotError as exc:
        raise _fail(str(exc).replace(token, "***")) from exc
    typer.echo(outcome)
    if dry_run and body:
        typer.echo(body)


def _llm_from_env(model: str, engine: str = "claude", companies: Path | None = None) -> Llm | None:
    """The configured labeler: the free rules, or a Claude client if ANTHROPIC_API_KEY is set
    (else None, cache-only mode)."""
    import os

    if engine in ("rules", "embedding"):
        path = companies or COMPANIES_FILE
        if not path.exists():
            raise _fail(f"{path} is missing; build it with `spillover company-names`")
        if engine == "embedding":
            # The free local model (needs `uv sync --extra ml`; downloads the pinned model once).
            from spillover.embed_labeler import EmbeddingLabeler

            try:
                return EmbeddingLabeler.load(path)
            except RuntimeError as exc:
                raise _fail(str(exc)) from exc
        return RulesExtractor.load(path)

    if not os.environ.get("ANTHROPIC_API_KEY", "").strip():
        return None
    try:
        return AnthropicLlm.from_env(model)
    except ImportError:
        raise _fail("the Anthropic SDK is not installed; run `uv sync --group llm`") from None


@app.command("ingest-headlines")
def ingest_headlines(
    config: Annotated[
        Path, typer.Option("--config", help="Sources file (see data/sources.example.toml).")
    ] = Path("data/sources.toml"),
    strict: Annotated[
        bool,
        typer.Option(
            "--strict",
            help="Fail when headlines are waiting for an API key or every model call failed "
            "(for scheduled runs, so a broken setup turns the run red instead of passing).",
        ),
    ] = False,
) -> None:
    """Fetch headline feeds, extract events (cache first) and append them to events/."""
    try:
        cfg = load_config(config)
        if not cfg.headlines:
            raise _fail(f"{config} lists no [[headlines]] feeds")
        llm = _llm_from_env(cfg.extractor.model, cfg.extractor.engine, cfg.extractor.companies)
        summary = run_headlines(cfg, http_get, llm)
    except (ConfigError, StoreError, FeedError, FetchError) as exc:
        raise _fail(redact(str(exc))) from exc
    typer.echo(
        f"feeds ok: {summary.feeds_ok}/{len(cfg.headlines)}; fetched {summary.fetched}, "
        f"already stored {summary.already_stored}, new records written {summary.written} "
        f"({summary.live_calls} model call(s), {summary.from_cache} from cache, "
        f"{summary.no_event} with no event, {summary.needs_review} need review)"
    )
    for line in summary.feed_errors:
        typer.echo(f"  feed problem: {line}", err=True)
    if summary.skipped_items:
        typer.echo(f"  note: {summary.skipped_items} feed item(s) skipped (no usable link or time)")
    if summary.pending_no_client:
        typer.echo(
            f"  note: {summary.pending_no_client} headline(s) wait for ANTHROPIC_API_KEY "
            "(nothing was guessed)"
        )
    if summary.deferred_by_cap:
        typer.echo(f"  note: {summary.deferred_by_cap} more deferred by max_new_per_run")
    for line in summary.extraction_errors[:10]:
        typer.echo(f"  extraction problem: {redact(line)}", err=True)
    if summary.feeds_ok == 0:
        raise _fail("no feed could be read")
    problem = headline_run_problem(summary)
    if strict and problem:
        raise _fail(problem)


@app.command("ingest-filings")
def ingest_filings(
    config: Annotated[
        Path, typer.Option("--config", help="Sources file (see data/sources.example.toml).")
    ] = Path("data/sources.toml"),
) -> None:
    """Add company events from SEC 8-K filings (typed by item number) to events/.

    Needs SEC_CONTACT: a contact email, which SEC requires automated tools to send.
    """
    import os

    try:
        cfg = load_config(config)
        if not cfg.filings:
            raise _fail(f"{config} lists no [[filings]] source")
        spec = cfg.filings[0]
        contact = os.environ.get("SEC_CONTACT", "")
        if not contact.strip():
            typer.echo(
                "skipped: SEC_CONTACT is not set. SEC requires a contact email from automated "
                "tools: add a repository secret named SEC_CONTACT (Settings > Secrets and "
                "variables > Actions)."
            )
            return
        summary = run_filings(sec_fetcher(contact), cfg.extractor.store, spec.form, spec.max_pages)
    except (ConfigError, StoreError, FetchError, FilingsError) as exc:
        raise _fail(redact(str(exc))) from exc
    typer.echo(
        f"{spec.name}: read {summary.filings} filing(s) in {summary.pages} page(s); "
        f"{summary.matched} event(s) from items {', '.join(FILING_ITEMS)}; "
        f"new records written {summary.written}"
    )
    if summary.no_ticker:
        typer.echo(
            f"  note: {len(summary.no_ticker)} matching filing(s) skipped (company has no listed "
            f"ticker): {'; '.join(summary.no_ticker[:5])}"
        )
    if summary.reached_limit:
        typer.echo(
            f"  note: every page was full, so filings older than {summary.pages} page(s) were not "
            "read this run (runs were probably skipped); raise max_pages to catch up",
            err=True,
        )


def headline_run_problem(summary: HeadlineSummary) -> str | None:
    """Why a headline run did nothing useful, or None. Partial failures (one refusal) are fine."""
    if summary.pending_no_client:
        return (
            f"{summary.pending_no_client} new headline(s) could not be extracted because "
            "ANTHROPIC_API_KEY is not set for this step. Check the repository secret's exact name."
        )
    if summary.extraction_errors and summary.live_calls == 0:
        kinds = sorted({k for e in summary.extraction_errors for k in re.findall(r"\[(\w+)\]", e)})
        # One example of the API's own reason (all calls usually fail the same way).
        reasons = [e.split("] ", 1)[1] for e in summary.extraction_errors if "] " in e]
        hint = ""
        if "AuthenticationError" in kinds or "PermissionDeniedError" in kinds:
            hint = " The API key was rejected: create a new key and update the secret."
        elif "BadRequestError" in kinds:
            hint = (
                " Often this means the Anthropic account has no credit: add billing in the Console."
            )
        elif "RateLimitError" in kinds:
            hint = " Rate limited: lower max_new_per_run or wait for the next run."
        said = f" The API said: {reasons[0]}" if reasons else ""
        return (
            f"every model call failed ({len(summary.extraction_errors)} headline(s); "
            f"{', '.join(kinds) or 'see above'}).{said}{hint}"
        )
    return None


@app.command("company-names")
def company_names(
    out: Annotated[Path, typer.Option(help="Where to write the snapshot.")] = COMPANIES_FILE,
) -> None:
    """Refresh the company name/ticker snapshot for the rule-based labeler (Wikidata, CC0)."""
    try:
        rows = fetch_companies(http_get)
    except FetchError as exc:
        raise _fail(redact(str(exc))) from exc
    if len(rows) < 500:
        raise _fail(f"only {len(rows)} companies came back; refusing to replace the snapshot")
    write_companies(out, rows)
    typer.echo(
        f"wrote {out}: {len(rows)} companies listed on the NYSE or Nasdaq (source: Wikidata, CC0)"
    )


@app.command("eval-extractor")
def eval_extractor(
    gold: Annotated[Path, typer.Option(help="Hand-labeled gold set (JSONL).")] = GOLD_FILE,
    cache: Annotated[Path, typer.Option(help="Extraction cache.")] = Path("events/extractions"),
    model: Annotated[str, typer.Option(help="Model id.")] = "claude-haiku-5-5",
    engine: Annotated[
        str,
        typer.Option(
            help="'rules' (free), 'embedding' (free local model, needs --extra ml) "
            "or 'claude' (needs a key and credit)."
        ),
    ] = "rules",
    out: Annotated[Path | None, typer.Option(help="Write the accuracy report here.")] = None,
) -> None:
    """Score a labeler against the hand-labeled gold set and report its accuracy."""
    if engine not in ("rules", "embedding", "claude"):
        raise _fail("engine must be 'rules', 'embedding' or 'claude'")
    try:
        rows, sha = load_gold(gold)
        llm = _llm_from_env(model, engine)
        report = evaluate_gold(rows, sha, llm, cache, llm.model_id if llm else model)
    except (GoldError, ExtractionError) as exc:
        raise _fail(str(exc)) from exc
    text = json.dumps(report.to_dict(), indent=2, sort_keys=True)
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text + "\n", encoding="utf-8")
    typer.echo(text)
    if not report.measurable:
        typer.echo(
            f"accuracy is not meaningful yet: {report.n_positive} of {report.n_scored} gold row(s) "
            f"are real events; always answering the most common label would score "
            f"{(report.majority_baseline or 0):.0%}. Label at least {MIN_POSITIVES} real events.",
            err=True,
        )
    if report.n_unscored:
        typer.echo(
            f"{report.n_unscored} row(s) not scored: no cached answer and no API key", err=True
        )


@app.command("gold-template")
def gold_template(
    store: Annotated[Path, typer.Option(help="Event store directory.")] = Path("events"),
    out: Annotated[
        Path, typer.Option(help="Where to write unlabeled candidates.")
    ] = CANDIDATES_FILE,
    n: Annotated[int, typer.Option(help="How many candidates.")] = 50,
) -> None:
    """Write unlabeled candidate headlines for a person to label into labels/gold.jsonl."""
    try:
        count = write_candidates(store, out, n)
    except StoreError as exc:
        raise _fail(str(exc)) from exc
    typer.echo(
        f"wrote {count} unlabeled candidate(s) to {out}. Fill in expected_type (a taxonomy name "
        "or NONE) and expected_entities for each, then save the result as labels/gold.jsonl."
    )


@app.command("placebo-events")
def placebo_events(
    root: Annotated[Path, typer.Option(help="Where the monthly draws are kept.")] = PLACEBO_DIR,
    months: Annotated[int, typer.Option(min=1, max=24, help="Whole future months to cover.")] = 3,
    per_month: Annotated[int, typer.Option(min=1, max=20, help="Random dates per month.")] = 4,
    today: Annotated[
        str | None, typer.Option(help="Override today (YYYY-MM-DD), for tests.")
    ] = None,
) -> None:
    """Pre-register random placebo dates for future months (never rewrites an existing month)."""
    from datetime import date as _date

    when = _date.fromisoformat(today) if today else datetime.now(UTC).date()
    created = ensure_future_draws(root, when, months, per_month)
    for path in created:
        typer.echo(f"drew {path}")
    typer.echo(f"{len(created)} new month(s) drawn; existing months are never rewritten")


@app.command("verify-outcomes")
def verify_outcomes_cmd(
    outcomes: OutcomesOpt = DEFAULT_OUTCOMES, predictions: PredictionsOpt = DEFAULT_PREDICTIONS
) -> None:
    """Re-derive every outcome hash and check it links to an intact prediction."""
    results = verify_outcomes(outcomes, predictions)
    bad = [r for r in results if r.problems]
    for r in bad:
        for problem in r.problems:
            typer.echo(f"{r.path}: {problem}", err=True)
    typer.echo(f"{len(results)} outcome(s) checked")
    if bad:
        raise _fail(f"{len(bad)} outcome(s) failed verification")


@app.command()
def scoreboard(
    claims_dir: Annotated[Path, typer.Option(help="Directory of claim files.")] = DEFAULT_CLAIMS,
    outcomes: OutcomesOpt = DEFAULT_OUTCOMES,
    out: Annotated[
        Path, typer.Option(help="Where to write the scoreboard JSON.")
    ] = DEFAULT_SCOREBOARD,
) -> None:
    """Build the scoreboard data from claims and outcome records (generated, never hand-edited)."""
    try:
        claims = [load_claim(p) for p in claim_files(claims_dir)]
        board = build_scoreboard(claims, outcomes)
    except (ClaimError, ScoreError) as exc:
        raise _fail(str(exc)) from exc
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(board, indent=2, sort_keys=True, default=str) + "\n", encoding="utf-8"
    )
    typer.echo(
        f"wrote {out}: {len(board['claims'])} claim(s), {len(board['contributors'])} contributor(s)"
    )


@app.command()
def stamp(predictions: PredictionsOpt = DEFAULT_PREDICTIONS) -> None:
    """Submit new predictions to OpenTimestamps (needs `uv sync --group ots`)."""
    try:
        created = stamp_new(predictions, ots=ots_binary())
    except StampError as exc:
        raise _fail(str(exc)) from exc
    for proof in created:
        typer.echo(f"stamped {proof}")
    typer.echo(f"{len(created)} new proof(s) (pending until Bitcoin confirms)")


@app.command()
def upgrade(predictions: PredictionsOpt = DEFAULT_PREDICTIONS) -> None:
    """Complete pending OpenTimestamps proofs once Bitcoin has confirmed them."""
    try:
        summary = upgrade_pending(predictions, ots=ots_binary())
    except StampError as exc:
        raise _fail(str(exc)) from exc
    typer.echo(f"{len(summary.confirmed)} confirmed, {len(summary.pending)} still pending")


# --- people's picks ------------------------------------------------------------------------------


def _picks_database() -> Ask:
    env = os.environ
    return database(env.get("SUPABASE_URL", ""), env.get("SUPABASE_SECRET_KEY", ""))


@app.command("close-picks")
def close_picks(
    root: Annotated[Path, typer.Option("--root", help="Folder of daily fingerprints.")] = PICKS_DIR,
) -> None:
    """Fingerprint each finished day's picks (needs SUPABASE_URL and SUPABASE_SECRET_KEY)."""
    try:
        written = close_days(_picks_database(), root)
    except (PicksError, FetchError) as exc:
        raise _fail(redact(str(exc))) from exc
    typer.echo(f"{len(written)} new day(s)")


@app.command("backup-picks")
def backup_picks(
    out: Annotated[Path, typer.Argument(help="Where to save it. Holds emails: keep it private.")],
) -> None:
    """Save a private copy of the picks database. Refuses to write inside this public repository."""
    if out.resolve().is_relative_to(Path.cwd().resolve()):
        raise _fail("save the backup outside this folder: it holds people's emails")
    try:
        saved = backup(_picks_database())
    except (PicksError, FetchError) as exc:
        raise _fail(redact(str(exc))) from exc
    out.write_text(json.dumps(saved) + "\n", encoding="utf-8")
    out.chmod(0o600)
    typer.echo(f"saved {len(saved['people'])} account(s) and {len(saved['picks'])} pick(s)")


# --- minute data (the 24/7 store) ---------------------------------------------------------------

MinutesRoot = Annotated[Path, typer.Option("--root", help="Folder of minute-store files.")]


@app.command("collect-minutes")
def collect_minutes(
    coins: Annotated[
        str, typer.Option(help="Comma-separated Hyperliquid markets, for example BTC,ETH,SOL.")
    ] = "BTC,ETH,SOL",
    root: MinutesRoot = MINUTES_DIR,
    changed_list: Annotated[
        Path | None,
        typer.Option("--changed-list", help="Also write the changed files here, one per line."),
    ] = None,
) -> None:
    """Save new 1-minute perpetual-futures candles from Hyperliquid (free, no key).

    The API keeps only about 3.5 days of minutes, so this runs every few hours (minutes.yml) and
    adds what is new to monthly Parquet files. Fails only if no market could be read at all.
    """
    markets = [c.strip() for c in coins.split(",") if c.strip()]
    try:
        results = collect_hyperliquid(http_post_json, root, markets, datetime.now(UTC))
    except (HyperliquidError, MinuteError) as exc:
        raise _fail(str(exc)) from exc
    changed: list[Path] = []
    for r in results:
        if r.error:
            typer.echo(f"warning: {r.coin}: {redact(r.error)}", err=True)
            continue
        if r.lost:
            typer.echo(
                f"warning: {r.coin}: {r.lost} of minutes aged out of the API before this run; "
                "that stretch stays missing",
                err=True,
            )
        changed += r.changed
        typer.echo(f"{r.coin}: {r.candles} candle(s) read, {len(r.changed)} file(s) changed")
    if changed_list is not None:
        changed_list.write_text("".join(f"{p}\n" for p in changed), encoding="utf-8")
    if results and all(r.error for r in results):
        raise _fail("no market could be read")


@app.command("minutes-files")
def minutes_files(
    license: Annotated[
        str, typer.Option(help="'public' (may go on the public release) or 'restricted'.")
    ],
    root: MinutesRoot = MINUTES_DIR,
    only: Annotated[
        Path | None,
        typer.Option("--only", help="Limit to the files listed in this file (one per line)."),
    ] = None,
) -> None:
    """List store files whose source's terms allow this kind of storage (used before uploads)."""
    if license not in ("public", "restricted"):
        raise _fail("license must be 'public' or 'restricted'")
    listed: list[Path] | None = None
    if only is not None:
        names = only.read_text(encoding="utf-8").splitlines() if only.exists() else []
        listed = [Path(n) for n in names if n.strip()]
    try:
        files = files_for(root, "public" if license == "public" else "restricted", listed)
    except MinuteError as exc:
        raise _fail(str(exc)) from exc
    for f in files:
        typer.echo(str(f))


@app.command("minutes-coverage")
def minutes_coverage(root: MinutesRoot = MINUTES_DIR) -> None:
    """What the minute store holds: each file's first and last minute, size and gaps."""
    try:
        rows = coverage(root)
    except MinuteError as exc:
        raise _fail(str(exc)) from exc
    for r in rows:
        typer.echo(
            f"{r.file}: {r.first:%Y-%m-%d %H:%M} to {r.last:%Y-%m-%d %H:%M} UTC, "
            f"{r.minutes} minute(s), {r.gaps} gap(s)"
        )
    if not rows:
        typer.echo(f"no minute files in {root}")


if __name__ == "__main__":  # pragma: no cover
    app()
