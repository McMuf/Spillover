import type { ClearChanceOut, Lookup, SimpleScoreOut, SiteClaim } from "../generated/site";

/** Words for the simple score and the chance of a clear answer. The engine computes every number here. */

export const SCORE_LABEL: Record<NonNullable<SimpleScoreOut["result"]>, string> = {
  called_it: "Called it",
  busted: "Busted",
  too_close: "Too close",
};

/** "about 1 time in 7". */
export const luckOdds = (p: number) => `about 1 time in ${Math.round(1 / p)}`;

/** Never shown without this: how often ordinary days would reach the same ends. */
export function luckText(s: SimpleScoreOut): string {
  return `Luck alone gives ${s.called_it} or more ${luckOdds(s.luck)}, and ${s.busted} or fewer just as often.`;
}

export function cutOffText(s: SimpleScoreOut): string {
  return `At ${s.needed} results, ${s.called_it} or more as claimed is "Called it" and ${s.busted} or fewer is "Busted".`;
}

/** One sentence on how the score and the strict verdict fit together. A score is never called proof. */
export function whyBoth(s: SimpleScoreOut, status: SiteClaim["status"]): string {
  if (status === "Inconclusive")
    return s.result === "too_close"
      ? "The strict test cannot tell either."
      : `Both are true: the score only counts results, and ${s.needed} are often too few to rule out luck.`;
  return "The score only counts results; the strict test also weighs how big each move was.";
}

export function oddsText(p: number): string {
  if (p < 0.02) return "almost never";
  if (p < 0.45) return `only ${luckOdds(p)}`;
  if (p < 0.95) return `about ${Math.round(p * 10)} times in 10`;
  return "almost every time";
}

const GOOD = 0.8;

function advice(good: number | null, perYear: number | null): string {
  if (good === null) return "Even 200 events would not be enough for 8 times in 10.";
  const years = perYear ? Math.max(1, Math.round(good / perYear)) : null;
  return `About ${good} events would show it 8 times in 10${years ? `, about ${years} ${years === 1 ? "year" : "years"} at the past pace` : ""}.`;
}

export function chanceText(c: ClearChanceOut): string {
  if (!c.points_as_claimed) return "The past average points the other way, so this claim is unlikely to find support.";
  const line = `Even if the past pattern is real, ${c.events} events would show it ${oddsText(c.chance)}.`;
  return c.chance >= GOOD ? line : `${line} ${advice(c.events_for_good, c.per_year)}`;
}

export interface DraftClaim {
  eventType: string;
  symbol: string;
  swing: boolean;
  windowEnd: string;
  baseline: string;
  events: number;
}

/**
 * The chance for a claim someone is still writing, when it asks the same question as one of the lookup
 * pages. The table has fixed sizes, so a size in between uses the next one down. Null: not known here.
 */
export function draftChance(d: DraftClaim, lookups: Lookup[]): { text: string; low: boolean } | null {
  if (!d.swing || d.windowEnd !== "+1_trading_day" || d.baseline !== "constant_mean") return null;
  const l = lookups.find((x) => x.event_type === d.eventType && x.symbol === d.symbol);
  const at = l?.chances.filter((c) => c.events <= d.events).at(-1);
  if (!l || !at) return null;
  if (l.mean !== null && l.mean <= 0) return { text: "Past moves here were no bigger than usual, so this claim is unlikely to find support.", low: true };
  const dates = l.events.filter((e) => e.size_rank !== null).map((e) => Date.parse(e.date)).sort((a, b) => a - b);
  const years = dates.length > 1 ? (dates.at(-1)! - dates[0]!) / (365.25 * 86_400_000) : 0;
  const line = `Even if the past pattern is real, ${at.events} events would show it ${oddsText(at.chance)}.`;
  if (at.chance >= GOOD) return { text: line, low: false };
  return { text: `${line} ${advice(l.chances.find((c) => c.chance >= GOOD)?.events ?? null, years > 0 ? (dates.length - 1) / years : null)}`, low: true };
}
