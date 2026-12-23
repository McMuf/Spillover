import type { Lookup, LookupEvent, SiteData } from "../generated/site";
import { isClear, rankPct } from "./format";

/**
 * The words on the lookup pages ("What usually happens to the S&P 500 after Fed decisions?"). Every
 * sentence is put together here by fixed rules from the engine's numbers. No AI writes or edits them.
 * They say what happened after the news, never that the news caused it.
 */

const REPORT: Record<string, { one: string; many: string; tab: string }> = {
  fed: { one: "Fed decision", many: "Fed decisions", tab: "Fed decisions" },
  cpi: { one: "inflation report", many: "inflation reports", tab: "Inflation (CPI)" },
  jobs: { one: "jobs report", many: "jobs reports", tab: "Jobs reports" },
};

const MARKET: Record<string, { name: string; tab: string }> = {
  sp500: { name: "the S&P 500", tab: "S&P 500" },
  nasdaq: { name: "the Nasdaq", tab: "Nasdaq" },
  dollar: { name: "the US dollar", tab: "US dollar" },
  yen: { name: "the dollar against the yen", tab: "Dollar vs yen" },
};

const BY_TYPE: Record<string, string> = { FOMC_DECISION: "fed", CPI_RELEASE: "cpi", JOBS_REPORT: "jobs" };

export const reportName = (page: string) => REPORT[page] ?? { one: page, many: page, tab: page };
export const marketName = (page: string) => MARKET[page] ?? { name: page, tab: page };

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const lookupPath = (l: Pick<Lookup, "report" | "market">): string => `after/${l.report}/${l.market}`;

export function findLookup(site: SiteData, report: string | undefined, market: string | undefined): Lookup | undefined {
  return site.lookups.find((l) => l.report === report && l.market === market);
}

/** "2026-12-09" as "December 9, 2026". */
export function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

const monthYear = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export function question(l: Lookup): string {
  return `What usually happens to ${marketName(l.market).name} after ${reportName(l.report).many}?`;
}

export const isCounted = (e: LookupEvent): boolean => e.size_rank !== null;
/** Did it move more than the middle ordinary stretch before it? */
export const isBigger = (e: LookupEvent): boolean => e.size_rank !== null && e.size_rank > 0.5;

/** The answer in one sentence, with what ordinary days would give next to it. */
export function answer(l: Lookup): string {
  const first = l.events.find(isCounted);
  if (!first) return `There is not enough history yet to say what ${marketName(l.market).name} does after ${reportName(l.report).many}.`;
  const half = Math.round(l.n_counted / 2);
  return `${upper(marketName(l.market).name)} moved more than on a normal day after ${l.n_bigger} of ${l.n_counted} ${reportName(l.report).many} since ${monthYear(first.date)}. Ordinary days would give about ${half}.`;
}

/** Clear on its own, but not once all the pairings that were checked are allowed for. */
export const onlyAlone = (l: Lookup): boolean => l.verdict === "too_close" && isClear(l);

/**
 * The label under the answer, from the engine's verdict: neutral unless the whole range is on one
 * side of a normal day and that still holds after allowing for `checked`, the number of pairings.
 */
export function verdict(l: Lookup, checked: number): { label: string; detail: string; clear: boolean } {
  switch (l.verdict) {
    case "bigger":
      return { label: "Bigger moves than usual", detail: "The difference is larger than chance would usually give, even after allowing for every pairing we checked.", clear: true };
    case "smaller":
      return { label: "Smaller moves than usual", detail: "The difference is larger than chance would usually give, even after allowing for every pairing we checked.", clear: true };
    case "too_few":
      return { label: "Too few to say", detail: `Only ${l.n_counted} ${reportName(l.report).many} can be counted so far.`, clear: false };
    default:
      return {
        label: "Too close to call",
        detail: onlyAlone(l)
          ? `It looks ${(l.mean ?? 0) > 0 ? "bigger" : "smaller"} on its own, but we checked ${checked} pairings like this one, so it could be chance.`
          : "The difference is small enough to be chance.",
        clear: false,
      };
  }
}

/** How often it rose afterwards, next to how often it rises anyway. */
export function upAndDown(l: Lookup): { after: string; ordinary: string | null } {
  const down = l.n_counted - l.n_up;
  const share = l.n_counted ? ` (up ${Math.round((l.n_up / l.n_counted) * 100)}% of the time)` : "";
  return {
    after: `Up ${l.n_up} times, down ${down} times${share}.`,
    ordinary: l.ordinary_up === null ? null : `Over ordinary two-day stretches it rises ${Math.round(l.ordinary_up * 100)}% of the time.`,
  };
}

/** Which other reports came out in the same days, in words. */
export function sharedWith(e: LookupEvent): string {
  const names = e.shared_with.map((t) => {
    const one = reportName(BY_TYPE[t] ?? "").one || "other scheduled report";
    return `${/^[aeiou]/i.test(one) ? "an" : "a"} ${one}`;
  });
  return names.join(" and ");
}

/** One past report, said in full: what a tap on its mark shows. */
export function eventSentence(l: Lookup, e: LookupEvent): string {
  const size = `${Math.abs(e.move * 100).toFixed(1)}%`;
  const moved = size === "0.0%" ? "barely moved" : `${e.move > 0 ? "rose" : "fell"} ${size}`;
  const head = `${longDate(e.date)}: ${marketName(l.market).name} ${moved} over that day and the next.`;
  if (e.size_rank === null) return `${head} Not counted, because the same days had ${sharedWith(e)}.`;
  return `${head} That is ${isBigger(e) ? "more" : "not more"} than on a normal day: a bigger move than ${rankPct(e.size_rank - 0.5)} of ordinary stretches before it.`;
}

/** Every pairing that has a range, biggest average move first. */
export function compared(all: Lookup[]): Lookup[] {
  return all.filter((l) => l.verdict !== "too_few").sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0) || lookupPath(a).localeCompare(lookupPath(b)));
}

/** The comparison page's answer: only the pairings that are clear are named. */
export function compareAnswer(rows: Lookup[]): string {
  const clear = rows.filter((l) => l.verdict === "bigger");
  if (rows.length === 0) return "There is not enough history to compare yet.";
  if (clear.length === 0) return `We checked ${rows.length} pairings of a report and a market. None is clearly followed by bigger moves than a normal day.`;
  const names = clear.map((l) => `${marketName(l.market).name} after ${reportName(l.report).many}`);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
  return `We checked ${rows.length} pairings of a report and a market. Bigger moves than on a normal day are clear for ${clear.length}: ${list}.${rows.length > clear.length ? " The rest are too close to call." : ""}`;
}
