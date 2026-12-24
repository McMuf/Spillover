import type { Preview, SiteData } from "../generated/site";
import type { SiteClaim, SiteEvent } from "../generated/site";
import { instrumentName, NAME_BY_SYMBOL } from "./brands";
import { intervalText, isClear, pct, rankPct, resultStat, TOO_CLOSE, type Stat } from "./format";

/** Topic labels for event types, shown as small grey chips. */
const CATEGORY: Record<string, string> = {
  EARNINGS_BEAT: "Earnings",
  EARNINGS_MISS: "Earnings",
  GUIDANCE_RAISE: "Earnings",
  GUIDANCE_CUT: "Earnings",
  CAPEX_RAISE: "AI & Tech",
  FCF_TURNS_NEGATIVE: "AI & Tech",
  TOKEN_UNLOCK: "Crypto",
  ACQUISITION_ANNOUNCED: "Deals",
  REGULATORY_ACTION: "Regulation",
  EXEC_DEPARTURE: "Leadership",
  FOMC_DECISION: "Fed & Macro",
  CPI_RELEASE: "Fed & Macro",
  JOBS_REPORT: "Fed & Macro",
  LARGE_MOVE_UP: "Price moves",
  LARGE_MOVE_DOWN: "Price moves",
  CYBER_INCIDENT: "Filings",
  BANKRUPTCY: "Filings",
  RESTATEMENT: "Filings",
  RANDOM_DATE: "Control test",
  MEGA_TECH_IPO: "Deals",
};

/** Claims that are live tests: everything except versions a newer registered version replaced. */
export function liveClaims(site: SiteData): SiteData["claims"] {
  return site.claims.filter((c) => !c.superseded_by);
}

export function categoryOf(eventType: string): string {
  return CATEGORY[eventType] ?? "Markets";
}

const EVENT_LABEL: Record<string, string> = {
  EARNINGS_BEAT: "a company beats earnings expectations",
  EARNINGS_MISS: "a company misses earnings expectations",
  GUIDANCE_RAISE: "a company raises its outlook",
  GUIDANCE_CUT: "a company cuts its outlook",
  CAPEX_RAISE: "a company plans to spend more on equipment and data centers",
  FCF_TURNS_NEGATIVE: "a company's free cash flow turns negative",
  TOKEN_UNLOCK: "a batch of locked crypto tokens is released",
  ACQUISITION_ANNOUNCED: "an acquisition is announced",
  REGULATORY_ACTION: "a regulator acts against a company",
  EXEC_DEPARTURE: "a CEO or CFO leaves",
  FOMC_DECISION: "the Federal Reserve announces an interest-rate decision",
  RANDOM_DATE: "nothing in particular happens (a randomly chosen day)",
  CPI_RELEASE: "the monthly US inflation report (CPI) comes out",
  JOBS_REPORT: "the monthly US jobs report comes out",
  LARGE_MOVE_UP: "the named stock jumps far more than usual",
  LARGE_MOVE_DOWN: "the named stock drops far more than usual",
  CYBER_INCIDENT: "a company reports a serious cyberattack to the SEC",
  BANKRUPTCY: "a company files for bankruptcy",
  RESTATEMENT: "a company says its past financial statements can't be relied on",
  MEGA_TECH_IPO: "a big tech company starts trading (an IPO or direct listing)",
};

export function eventLabel(eventType: string): string {
  return EVENT_LABEL[eventType] ?? eventType.replace(/_/g, " ").toLowerCase();
}

/** Plural noun phrases for headlines: "The S&P 500 moves more than usual after Fed rate decisions". */
const EVENT_SHORT: Record<string, string> = {
  EARNINGS_BEAT: "earnings beats",
  EARNINGS_MISS: "earnings misses",
  GUIDANCE_RAISE: "raised outlooks",
  GUIDANCE_CUT: "cut outlooks",
  CAPEX_RAISE: "capex increases",
  FCF_TURNS_NEGATIVE: "negative free cash flow",
  TOKEN_UNLOCK: "token unlocks",
  ACQUISITION_ANNOUNCED: "acquisition news",
  REGULATORY_ACTION: "regulatory action",
  EXEC_DEPARTURE: "CEO and CFO exits",
  FOMC_DECISION: "Fed rate decisions",
  RANDOM_DATE: "random days",
  CPI_RELEASE: "inflation reports",
  JOBS_REPORT: "jobs reports",
  LARGE_MOVE_UP: "big up days",
  LARGE_MOVE_DOWN: "big down days",
  CYBER_INCIDENT: "reported cyberattacks",
  BANKRUPTCY: "bankruptcies",
  RESTATEMENT: "restated accounts",
};

/** How a symbol reads mid-sentence. Indices and funds take "the". */
const SHORT_NAME: Record<string, string> = {
  SPX: "the S&P 500",
  NASDAQ: "the Nasdaq",
  XLK: "the tech-sector ETF",
  MKT: "the market",
  USD: "the dollar",
  USDJPY: "the dollar–yen rate",
  WTI: "oil",
  SOX: "the chip sector",
  NQCYBR: "the cybersecurity sector",
  NQROBO: "the AI and robotics sector",
};

export function shortName(symbol: string): string {
  return SHORT_NAME[symbol.toUpperCase()] ?? instrumentName(symbol);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A short, plain headline for a claim. The registered statement is always shown alongside it. */
export function shortHeadline(item: SiteClaim): string {
  const c = item.claim;
  const name = shortName(c.instrument.symbol);
  const ev = EVENT_SHORT[c.event_type] ?? c.event_type.replace(/_/g, " ").toLowerCase();
  if (c.event_type === "RANDOM_DATE") return `Placebo: does ${name} move on random days?`;
  if (c.measure === "abs_excess_return") return `${capitalize(name)} moves ${c.expected_sign === "negative" ? "less" : "more"} than ${c.baseline === "factor_only" ? "the wider market explains" : "usual"} after ${ev}`;
  return c.expected_sign === "positive"
    ? `${capitalize(name)} beats the market after ${ev}`
    : `${capitalize(name)} lags the market after ${ev}`;
}

/** "+1_trading_day" -> "the event day and the next trading day". */
export function windowWords(end: string): string {
  const m = /^\+(\d+)_trading_days?$/.exec(end);
  const n = m ? Number(m[1]) : 1;
  return n === 1 ? "the event day and the next trading day" : `the event day and the next ${n} trading days`;
}

/** What the claim measures, in words a non-specialist can follow. */
export function whatWeTest(item: SiteClaim): string {
  const c = item.claim;
  const name = shortName(c.instrument.symbol);
  const what =
    c.measure === "abs_excess_return"
      ? `${name} moves by ${c.expected_sign === "negative" ? "less" : "more"} than it usually does, in either direction`
      : c.expected_sign === "positive"
        ? `${name} rises by more than the rest of the market explains`
        : `${name} falls by more than the rest of the market explains`;
  const against = c.baseline === "factor_only" ? "what the overall market already explains" : "its own normal day-to-day movement";
  return `Each time ${eventLabel(c.event_type)}, we check whether ${what} over ${windowWords(c.window.end)}, compared with ${against}.`;
}

export interface Verdict {
  headline: string;
  detail: string;
}

export interface PastAnswer {
  /** "Too close to call", or which side of a normal day the whole range is on. */
  label: string;
  /** The average next to what a normal day gives. */
  sentence: string;
  /** The same average for a card: the number, then what it is and what a normal day gives. */
  number: string;
  about: string;
  clear: boolean;
}

/**
 * The question behind this claim, when its history looks clear on its own but stops being clear once every
 * question we can check is allowed for. The lookup and hunch pages allow for that, so the stricter reading is
 * shown everywhere and no two pages disagree. Wording only: grading never uses this.
 */
export function clearOnlyAlone(item: SiteClaim, previews: Preview[]): Preview | undefined {
  const c = item.claim;
  if (!item.backtest || !isClear(item.backtest) || c.instrument.basket || c.factors || c.factor !== "MKT") return undefined;
  const days = Number(/^\+(\d+)_/.exec(c.window.end)?.[1]);
  return previews.find((p) => p.event_type === c.event_type && p.symbol === c.instrument.symbol && p.measure === c.measure && p.baseline === c.baseline && p.end_offset === days && p.verdict === "too_close");
}

/** The claim's number and its colour, neutral when it is too close to call or clear only on its own. */
export function pastStat(item: SiteClaim, previews: Preview[]): Stat {
  const s = resultStat(item.claim.measure, item.backtest);
  return clearOnlyAlone(item, previews) ? { ...s, short: TOO_CLOSE, cls: "text-muted", dir: "flat" } : s;
}

/** What past events show, by fixed rules: neutral unless the whole range is on one side of a normal day. */
export function pastAnswer(item: SiteClaim, previews: Preview[]): PastAnswer | null {
  const b = item.backtest;
  if (!b || b.mean === null) return null;
  const c = item.claim;
  const name = shortName(c.instrument.symbol);
  const over = `Across ${b.n_effective} past ${c.event_type === "RANDOM_DATE" ? "random days" : (EVENT_SHORT[c.event_type] ?? "events")}`;
  const alone = clearOnlyAlone(item, previews);
  const clear = isClear(b) && !alone;
  const up = b.mean > 0;
  if (c.measure === "abs_excess_return") {
    return {
      label: clear ? `${up ? "Bigger" : "Smaller"} moves than usual` : capitalize(TOO_CLOSE),
      sentence: `${over}, ${name}'s move was on average bigger than ${rankPct(b.mean)} of those on normal days. A typical day gives 50%.${alone ? ` It looks ${up ? "bigger" : "smaller"} on its own, but we checked ${alone.checked} questions like this one, so it could be chance.` : ""}`,
      number: rankPct(b.mean),
      about: "of normal days had a smaller move, on average. 50% is typical.",
      clear,
    };
  }
  const against = c.baseline === "factor_only" ? "what the wider market explains" : "a normal day";
  return {
    label: clear ? `${up ? "Higher" : "Lower"} than usual` : capitalize(TOO_CLOSE),
    sentence: `${over}, ${name}'s average move was ${pct(b.mean)} compared with ${against}. A typical day gives 0%.${alone ? ` It looks ${up ? "higher" : "lower"} on its own, but we checked ${alone.checked} questions like this one, so it could be chance.` : ""}`,
    number: pct(b.mean),
    about: `on average, compared with ${against}. 0% is typical.`,
    clear,
  };
}

/** What the past data says, plainly. A backtest is practice, so it never reads as a result. */
export function whatPastDataSays(item: SiteClaim, previews: Preview[]): Verdict {
  const b = item.backtest;
  const past = pastAnswer(item, previews);
  if (!b || !past) return { headline: "No backtest yet", detail: item.backtest_error ?? "There is not enough history to test this claim yet." };
  const m = item.claim.measure;
  const normal = m === "abs_excess_return" ? "the typical 50%" : "zero";
  const range = `The range of plausible values, ${intervalText(b.ci_lo, b.ci_hi, m)}, ${isClear(b) ? "does not include" : "includes"} ${normal}`;
  return {
    headline: `${past.label}. ${past.sentence.replace(/\.$/, "")}`,
    detail: clearOnlyAlone(item, previews) ? `${range}, but one clear range among many checked is not enough.` : past.clear ? `${range}. That is a pattern in history, not proof it will repeat.` : `${range}, so the difference is small enough to be chance.`,
  };
}

const ACRONYMS: Record<string, string> = { fomc: "FOMC", cpi: "CPI", fcf: "FCF", capex: "Capex", ceo: "CEO", cfo: "CFO" };

export function eventTitle(e: Pick<SiteEvent, "event_type">): string {
  const words = e.event_type.split("_").map((w) => w.toLowerCase());
  return capitalize(words.map((w) => ACRONYMS[w] ?? w).join(" "));
}

/** Who an event is about, as a reader would name them. */
export function entityName(e: Pick<SiteEvent, "entities" | "event_type">): string {
  const first = e.entities[0];
  if (!first || first === "NONE") return e.event_type === "RANDOM_DATE" ? "Placebo calendar" : "Unattributed";
  return NAME_BY_SYMBOL[first] ?? first;
}

/** A headline for an event card. */
export function eventHeadline(e: Pick<SiteEvent, "entities" | "event_type">): string {
  if (e.event_type === "FOMC_DECISION") return "Fed announces a rate decision";
  if (e.event_type === "CPI_RELEASE") return "US inflation report (CPI) released";
  if (e.event_type === "JOBS_REPORT") return "US jobs report released";
  if (e.event_type === "RANDOM_DATE") return "Placebo day: nothing should happen";
  return `${entityName(e)}: ${eventTitle(e).toLowerCase()}`;
}

/** One plain sentence about an event, for the feed. */
export function eventSentence(e: Pick<SiteEvent, "entities" | "event_type" | "scheduled">): string {
  if (e.event_type === "FOMC_DECISION") return "The Federal Reserve announced its interest-rate decision. Scheduled in advance on the Fed's calendar.";
  if (e.event_type === "CPI_RELEASE") return "The monthly US inflation report (Consumer Price Index) came out at 8:30 a.m. New York time, before stocks open.";
  if (e.event_type === "JOBS_REPORT") return "The monthly US jobs report (payrolls and unemployment) came out at 8:30 a.m. New York time.";
  if (e.event_type === "RANDOM_DATE") return "A randomly chosen control day. Nothing unusual should show up here; if it does, something is broken.";
  return `${capitalize(eventLabel(e.event_type))}${e.scheduled ? " (scheduled)" : ""}.`;
}

/* ---------- Second-order links, outlet claims and the priced-in check ---------- */

const RELATION_WORDS: Record<string, string> = {
  supplier: "a supplier of",
  customer: "a customer of",
  competitor: "a competitor of",
  peer: "a peer of",
  cross_asset: "a market linked to",
};

/** "TSMC is a supplier of Nvidia", for a second-order claim; null otherwise. */
export function relationText(item: SiteClaim): string | null {
  const c = item.claim;
  if (!c.relation) return null;
  const whom = c.trigger_entities.map(shortName).join(" or ");
  return `${shortName(c.instrument.symbol)} is ${RELATION_WORDS[c.relation] ?? c.relation} ${whom}`;
}

/** Outlet names for a claim that counts only stories those outlets broke. */
export function outletsText(item: SiteClaim): string | null {
  const list = item.claim.reported_by;
  return list ? list.join(", ") : null;
}

/** Did prices move before the news? Plain words for the priced-in check. Never part of the grade. */
export function beforeTheNews(item: SiteClaim): Verdict | null {
  const p = item.backtest?.priced_in;
  if (!p) return null;
  if (p.n_events < 2) return { headline: p.verdict, detail: "This is shown once at least two past events have the days before them in the data." };
  const name = shortName(item.claim.instrument.symbol);
  const window = `the ${p.pre_days} trading days before the news`;
  if (item.claim.measure === "abs_excess_return") {
    const v = p.mean ?? 0;
    return {
      headline: p.verdict,
      detail: `In ${window}, ${name}'s moves were bigger than ${rankPct(v)} of normal stretches of the same length ${intervalText(p.ci_lo, p.ci_hi, item.claim.measure)}. A description only, never part of the grade.`,
    };
  }
  const share = p.share_before !== null ? ` About ${Math.round(p.share_before * 100)}% of the combined move came before the news.` : "";
  return {
    headline: p.verdict,
    detail: `In ${window}, ${name} moved ${pct(p.mean)} beyond normal ${intervalText(p.ci_lo, p.ci_hi)}, against ${pct(p.event_mean)} in the claim's own window.${share} A description only, never part of the grade.`,
  };
}
