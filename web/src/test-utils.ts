import type { Pick } from "./lib/picks";
import type { Backtest, Preview, Report, SiteClaim, SiteData, Lookup } from "./generated/site";

/** Fully typed factories: if the engine's schema changes, these stop compiling. */
export function makeBacktest(over: Partial<Backtest> = {}): Backtest {
  return {
    claim_id: "clm_demo_v1",
    statement: "demo",
    instrument: "ABC · us_equity",
    baseline: "factor_only",
    measure: "abnormal_return",
    expected_sign: "negative",
    window_days: 2,
    data_synthetic: true,
    as_of: "2025-12-26",
    n_matched: 40,
    n_no_history: 2,
    n_scheduled_overlap: 1,
    n_overlap_collapsed: 1,
    n_effective: 36,
    min_events: 8,
    mean: -0.0123,
    ci_lo: -0.02,
    ci_hi: -0.004,
    p_value: 0.004,
    verdict: "Consistent with the claim in sample",
    events: [{ event_id: "ev1", event_date: "2025-01-02", car: -0.01, value: -0.01 }],
    horizons: [],
    priced_in: null,
    clear_chance: null,
    ...over,
  } as Backtest;
}

export function makeClaim(id = "clm_demo_v1", over: Partial<SiteClaim> = {}): SiteClaim {
  return {
    claim: {
      id,
      statement: "After a headline, ABC falls by more than the market explains.",
      event_type: "DEMO_EVENT",
      trigger_entities: ["ABC"],
      instrument: { venue: "us_equity", symbol: "ABC", basket: null },
      window: { start: "first_report", end: "+1_trading_day" },
      expected_sign: "negative",
      decompose: [],
      baseline: "factor_only",
      factor: "MKT",
      factors: null,
      measure: "abnormal_return",
      confidence: null,
      success: { spillover_ci_excludes_zero: true, min_forward_events: 8 },
      falsifier: "The interval includes zero after eight forward events.",
      registered_by: "someone",
      responds_to: null,
      relation: null,
      reported_by: null,
      analyst: null,
      versions_previewed: null,
      registered_at: "set_by_ci_on_merge",
    },
    yaml: "id: " + id + "\n",
    status: "Draft",
    backtest: makeBacktest({ claim_id: id }),
    backtest_error: null,
    chart: null,
    forward_log: [],
    event_ids: ["ev1"],
    challenges: [],
    replications: [],
    superseded_by: null,
    idea: `DEMO_EVENT|ABC|us_equity:${id}|+1|direction|MKT|`,
    responses: [],
    relation_source: null,
    score: null,
    reports: [],
    unsaved_report: null,
    ...over,
  };
}

export function makeSite(claims: SiteClaim[] = [makeClaim()]): SiteData {
  return {
    schema_version: 1,
    meta: { repo: "McMuf/Spillover", engine_version: "0", rules_version: "0.1", data_synthetic: true, data_as_of: "2025-12-26", priced_symbols: ["SPX", "ABC"], jobs: [] },
    claims,
    events: [{ event_id: "ev1", event_type: "DEMO_EVENT", entities: ["ABC"], date: "2025-01-02", scheduled: false, source: "test", claims: [] }],
    scoreboard: {
      schema_version: 1,
      rules_version: "0.1",
      engine_version: "0",
      as_of: null,
      synthetic: true,
      claims: [],
      contributors: [],
      analysts: [],
      calibration: [],
      placebo: { claims: [], alert: false, message: "No placebo claim has shown a significant result." },
      notes: [],
    },
    labeling: { candidates: [], event_types: [{ name: "NONE", definition: "None of the above." }], gold_rows: 0, gold: [], accuracy: null },
    taxonomy: [
      { name: "FOMC_DECISION", definition: "A Fed rate decision.", origin: "calendar", past_events: 40 },
      { name: "CYBER_INCIDENT", definition: "A company discloses a cyber incident.", origin: "filings", past_events: 3 },
      { name: "RANDOM_DATE", definition: "A random date.", origin: "control", past_events: 50 },
    ],
    news: [],
    upcoming: [],
    headlines: [],
    community: { ask_category: null, questions: [], threads: [], comments: [], fetched_at: null },
    icons: { domains: {}, symbols: {}, people: {} },
    relations: [],
    lookups: [makeLookup()],
    previews: [makePreview()],
  };
}

/** One answer of the hunch page: do stocks move more than usual by the day after a Fed decision? */
export function makePreview(over: Partial<Preview> = {}): Preview {
  return {
    event_type: "FOMC_DECISION",
    symbol: "SPX",
    end_offset: 1,
    measure: "abs_excess_return",
    baseline: "constant_mean",
    n_counted: 40,
    n_over: 26,
    n_under: 14,
    typical: 0.5,
    n_shared: 3,
    n_no_history: 2,
    since: "2021-07-28",
    next_date: "2027-01-27",
    mean: 0.07,
    ci_lo: -0.01,
    ci_hi: 0.15,
    p_value: 0.09,
    q_value: 0.2,
    checked: 40,
    verdict: "too_close",
    levels: [0.9, 0.2, 0.7],
    chance: null,
    ...over,
  };
}

/** A lookup page's data: four counted Fed decisions and one that shared its days with other news. */
export function makeLookup(over: Partial<Lookup> = {}): Lookup {
  const event = (date: string, move: number, size_rank: number | null, shared_with: string[] = []) => ({ event_id: `fomc_${date}`, date, move, size_rank, shared_with });
  return {
    report: "fed",
    market: "sp500",
    event_type: "FOMC_DECISION",
    symbol: "SPX",
    window_days: 2,
    n_counted: 4,
    n_bigger: 3,
    n_up: 2,
    ordinary_up: 0.58,
    n_ordinary: 900,
    mean: 0.1,
    ci_lo: -0.05,
    ci_hi: 0.25,
    p_value: 0.12,
    q_value: 0.3,
    verdict: "too_close",
    n_no_history: 0,
    next_date: "2099-01-28",
    events: [
      event("2025-01-29", 0.012, 0.8),
      event("2025-03-19", -0.021, 0.95),
      event("2025-05-07", 0.001, 0.1),
      event("2025-06-11", -0.004, null, ["CPI_RELEASE"]),
      event("2025-07-30", -0.009, 0.7),
    ],
    claim_ids: [],
    chances: [],
    ...over,
  };
}

/** A Fed claim about size with these results so far: 1 went as claimed, 0 did not. */
export function liveClaim(results: number[], over: Partial<SiteClaim> = {}): SiteClaim {
  const base = makeClaim("clm_fed_v1", { status: "Proposed" });
  const hits = results.filter(Boolean).length;
  const result = results.length < 8 ? null : hits >= 6 ? "called_it" : hits <= 2 ? "busted" : "too_close";
  return {
    ...base,
    claim: { ...base.claim, event_type: "FOMC_DECISION", trigger_entities: ["FED"], measure: "abs_excess_return", baseline: "constant_mean", expected_sign: "positive", instrument: { venue: "us_index", symbol: "SPX", basket: null } },
    score: { needed: 8, counted: results.length, hits, called_it: 6, busted: 2, luck: 37 / 256, result },
    forward_log: results.map((hit, i) => ({ event_id: `e${i}`, event_date: `2027-0${i + 1}-10`, created_at: "2027-01-01T00:00:00Z", sha256: "a".repeat(64), status: "graded", hit: !!hit, value: hit ? 0.21 : -0.18, counted: true, left_out: null, proof: "none", checkins: [] })),
    ...over,
  };
}

export const makePick = (over: Partial<Pick> = {}): Pick => ({ id: 1, claim_id: "clm_fed_v1", side: "yes", picked_at: "2027-01-01T12:00:00Z", ended_at: null, ...over });

/** A saved report of `liveClaim`: three of eight events in, two as claimed, and one left out. */
export function makeReport(over: Partial<Report> = {}): Report {
  const event = (n: number, hit: boolean | null, value: number | null, left_out: Report["events"][number]["left_out"] = null): Report["events"][number] => ({
    event_id: `e${n}`,
    date: `2027-0${n}-10`,
    locked_at: "2027-01-01T00:00:00Z",
    prediction_sha256: "a".repeat(64),
    hit,
    value,
    counted: left_out === null,
    left_out,
  });
  return {
    schema_version: 1,
    claim_id: "clm_fed_v1",
    claim_version: 1,
    statement: "On Fed decision days, the S&P 500 moves more than usual.",
    registered_by: "someone",
    registered_at: "2026-11-20T18:00:00Z",
    date: "2027-04-11",
    commit: "b".repeat(40),
    data_as_of: "2027-04-10",
    data_synthetic: false,
    rules_version: "0.2",
    engine_version: "0",
    superseded_by: null,
    status: "Proposed",
    needed: 8,
    counted: 3,
    hits: 2,
    mean: 0.08,
    ci_lo: -0.3,
    ci_hi: 0.4,
    p_value: 0.4,
    q_value: null,
    called_it: 6,
    busted: 2,
    luck: 37 / 256,
    result: null,
    events: [event(1, true, 0.21), event(2, true, 0.3), event(3, false, -0.18), event(4, true, 0.1, "other_news")],
    history: { n_matched: 40, n_no_history: 2, n_scheduled_overlap: 1, n_overlap_collapsed: 1, n_effective: 36, mean: 0.05, ci_lo: -0.01, ci_hi: 0.11, p_value: 0.09, events: [["2025-01-29", 0.3], ["2025-03-19", 0.45]] },
    sources: [
      { what: "dates", name: "FOMC calendar", owner: "Federal Reserve", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" },
      { what: "prices", name: "SP500 on FRED", owner: "S&P Dow Jones Indices LLC", url: "https://fred.stlouisfed.org/series/SP500" },
    ],
    sha256: "c".repeat(64),
    ...over,
  };
}
