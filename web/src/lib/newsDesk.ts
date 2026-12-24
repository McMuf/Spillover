import type { Lookup, SiteData } from "../generated/site";
import type { Headline } from "./liveNews";
import { lookupPath, marketName, reportName, verdict } from "./lookup";
import { claimsAboutType, isTestable } from "./news";
import { eventLabel, pastAnswer, shortHeadline } from "./plain";

/**
 * Which headlines the News page leads with, and what past data goes beside them. Display only: matching a
 * headline to a report here never adds an event to the record or grades anything.
 */

/** A rate decision, in the words headlines use. "Fed" is matched as written, so "fed up" is not. */
const FED = [
  /\b(Fed|Federal Reserve)\b(?!['’]s (favou?red|preferred)).{0,60}\b([Rr]ais|[Hh]ik|[Cc]ut|[Ll]ower|[Hh]old|[Kk]eep|[Ll]eav|[Pp]aus)\w*\b.{0,40}\b([Rr]ates?|[Uu]nchanged|[Ss]teady)\b/,
  /\b(Fed|Federal Reserve)\b.{0,20}\b([Rr]ate|[Pp]olicy|[Ii]nterest[- ][Rr]ate) ([Dd]ecision|[Mm]eeting|[Cc]ut|[Hh]ike)\b/,
  /\bFOMC\b/,
];
const CPI = [/\bCPI\b/, /\bconsumer price index\b/i, /\bconsumer prices\b/i];
const JOBS = [/\bjobs report\b/i, /\b(nonfarm|non-farm) payrolls?\b/i, /\bU\.?S\.? (payrolls|unemployment rate)\b/i];
/** Our history is about US reports, so another country's inflation or jobs figures do not match. */
const ELSEWHERE =
  /\b(UK|U\.K\.|Brit(ain|ish)|England|Euro(pe|pean)?|euro ?zone|German[y]?|French|France|Ital(y|ian)|Spain|Spanish|Japan(ese)?|Tokyo|China|Chinese|India[n]?|Canad(a|ian)|Australian?|Mexic(o|an)|Brazil(ian)?|Turk(ey|ish)|Argentin\w+|Korean?|Swiss|Switzerland|Swed(en|ish)|Norw(ay|egian)|Russian?)\b/i;

const BY_TYPE: Record<string, string> = { FOMC_DECISION: "fed", CPI_RELEASE: "cpi", JOBS_REPORT: "jobs" };

/** The report we hold history for that a headline is about ("fed", "cpi", "jobs"), or null. */
export function reportOf(h: Pick<Headline, "title" | "event_type">): string | null {
  if (BY_TYPE[h.event_type]) return BY_TYPE[h.event_type]!;
  const has = (rules: RegExp[]) => rules.some((r) => r.test(h.title));
  if (has(FED)) return "fed";
  if (ELSEWHERE.test(h.title)) return null;
  return has(CPI) ? "cpi" : has(JOBS) ? "jobs" : null;
}

export interface PastTimes {
  /** How many past events there are. */
  n: number;
  note: string;
  rows: { name: string; symbol: string; to: string; score: string | null; label: string; clear: boolean }[];
}

/** What every market we follow did after past reports of one kind. */
export function pastReports(site: SiteData, report: string): PastTimes | null {
  const all = site.lookups.filter((l: Lookup) => l.report === report && l.n_counted > 0);
  if (all.length === 0) return null;
  return {
    n: Math.max(...all.map((l) => l.n_counted)),
    note: `How many ${reportName(report).many} were followed by a bigger move than on a normal day. Ordinary days would give about half.`,
    rows: all.map((l) => {
      const v = verdict(l, site.lookups.length);
      return { name: marketName(l.market).tab, symbol: l.symbol, to: `/${lookupPath(l)}`, score: `${l.n_bigger} of ${l.n_counted}`, label: v.label, clear: v.clear };
    }),
  };
}

/** What we have next to a headline: past reports of that kind, or claims already tested on that kind of event. */
export function pastTimes(site: SiteData, h: Headline): PastTimes | null {
  const report = reportOf(h);
  if (report) return pastReports(site, report);
  if (h.event_type === "NONE") return null;
  const tested = claimsAboutType(site, h.event_type).flatMap((c) => {
    const past = pastAnswer(c, site.previews);
    return past && c.backtest ? [{ c, past, n: c.backtest.n_effective }] : [];
  });
  if (tested.length === 0) return null;
  return {
    n: Math.max(...tested.map((t) => t.n)),
    note: "What each claim about this kind of news shows so far, compared with a normal day.",
    rows: tested.map(({ c, past }) => ({ name: shortHeadline(c), symbol: c.claim.instrument.symbol, to: `/claims/${c.claim.id}`, score: null, label: past.label, clear: past.clear })),
  };
}

/** The kind of event a headline was matched to, in words, or null. */
export function matchedTo(h: Headline): string | null {
  const report = reportOf(h);
  return report ? reportName(report).many : h.event_type === "NONE" ? null : eventLabel(h.event_type);
}

/** Headlines we can say something about come first: with history, then testable; newest first within each. */
export function desk(site: SiteData, list: Headline[]): { lead: Headline[]; other: Headline[] } {
  const rank = (h: Headline) => (pastTimes(site, h) && (reportOf(h) || isTestable(h, site)) ? 2 : isTestable(h, site) ? 1 : 0);
  const newest = (a: Headline, b: Headline) => b.seen_at.localeCompare(a.seen_at);
  const lead = list.filter((h) => rank(h) > 0).sort((a, b) => rank(b) - rank(a) || newest(a, b));
  // Among the rest, ones matched to a kind of event we cannot test yet come first.
  const other = list.filter((h) => rank(h) === 0).sort((a, b) => Number(!!matchedTo(b)) - Number(!!matchedTo(a)) || newest(a, b));
  return { lead, other };
}
