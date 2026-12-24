import type { SiteClaim } from "../generated/site";
import { claimParts, countedRows, layersOf, liveSlots, type Slot } from "./card";
import { luckOdds, luckText, SCORE_LABEL } from "./score";

/**
 * The words on a claim's tracker and share cards, one set per moment in its life. Fixed rules from the
 * engine's numbers: never a visitor's text, and never a score without what ordinary days would give.
 */

/** The scheduled days people already have a name for. */
interface Day {
  /** On a headline, in a sentence, and the news itself. */
  name: string;
  one: string;
  many: string;
  news: string;
}
const DAY: Record<string, Day> = {
  FOMC_DECISION: { name: "Fed day", one: "Fed day", many: "Fed days", news: "Fed decision" },
  CPI_RELEASE: { name: "Inflation day", one: "inflation report", many: "inflation report days", news: "inflation report" },
  JOBS_REPORT: { name: "Jobs day", one: "jobs report", many: "jobs report days", news: "jobs report" },
};
const dayOf = (item: SiteClaim): Day => DAY[item.claim.event_type] ?? { name: "News day", one: "event", many: "events", news: "news" };

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const market = (item: SiteClaim) => {
  const p = claimParts(item);
  return `${p.the}${p.market}`;
};
export const isSize = (item: SiteClaim) => item.claim.measure === "abs_excess_return";
const beyond = (item: SiteClaim) => item.claim.baseline === "factor_only";
/** "moved more than usual", for a claim about size. */
const moved = (item: SiteClaim) => `moved more than ${beyond(item) ? "the wider market explains" : "usual"}`;

/** The claim as the question people ask. */
export function questionOf(item: SiteClaim): string {
  const p = claimParts(item);
  if (item.claim.event_type === "RANDOM_DATE") return `Does ${market(item)} do anything unusual on random days?`;
  const d = DAY[item.claim.event_type];
  return `Does ${market(item)} ${p.should} ${d ? `on ${d.many}` : `after ${p.when.replace(/ is announced/, "").trim()}`}?`;
}

/** What adds a layer to the basin: "Fed day". */
export const layerName = (item: SiteClaim) => dayOf(item).one;

/** What ordinary days would score out of n, where we know it. */
export const ordinaryScore = (n: number) => (n % 2 === 0 ? `about ${n / 2}` : `${(n - 1) / 2} or ${(n + 1) / 2}`);

/** The big line on the tracker. */
export function scoreLine(item: SiteClaim): string {
  const n = countedRows(item).length;
  const hits = countedRows(item).filter((r) => r.hit).length;
  if (n === 0) return "No results yet";
  if (!isSize(item) || !item.score) return `${n} of ${item.claim.success.min_forward_events} results in`;
  return item.score.result ? `${SCORE_LABEL[item.score.result]}: ${hits} of ${n}` : `${hits} of ${n} so far`;
}

/** What to set the score against, and when it ends. */
export function scoreNote(item: SiteClaim): string {
  const n = countedRows(item).length;
  const needed = item.claim.success.min_forward_events;
  const end = `The final call comes after ${needed} ${dayOf(item).many}.`;
  if (!isSize(item) || !item.score) return n >= needed ? "" : end;
  if (item.score.result) return `Ordinary days would score ${ordinaryScore(n)}. ${luckText(item.score)}`;
  if (n === 0) return `${end} Ordinary days would score ${ordinaryScore(needed)}.`;
  if (n === 1) return `An ordinary day would score that about half the time. ${end}`;
  return `${cap(word(n))} ordinary days would score ${ordinaryScore(n)}. ${end}`;
}

/** How big one result was, next to normal days. `value` is the size rank minus one half. */
export function sizeText(item: SiteClaim, value: number, who = "It"): string {
  const what = `${who} moved ${value <= -0.5 ? "less" : "more"}${beyond(item) ? " beyond the wider market" : ""} than on`;
  if (Math.abs(value) >= 0.5) return `${what} any normal day we compare with`;
  // Rounding must not turn "nearly every day" into every day.
  const share = Math.min(99, Math.max(1, Math.round((value + 0.5) * 100)));
  return `${what} ${value > 0 ? "" : "only "}${share}% of normal days`;
}

export type MomentKind = "locked" | "day" | "result" | "running" | "called_it" | "busted" | "too_close";
export interface Moment {
  kind: MomentKind;
  headline: string;
  line: string;
  layers: Slot[];
}

const FLIP: Record<NonNullable<NonNullable<SiteClaim["score"]>["result"]>, "called_it" | "busted" | "too_close"> = { called_it: "busted", busted: "called_it", too_close: "too_close" };
const flipSlot = (s: Slot): Slot => (s === "hit" ? "miss" : s === "miss" ? "hit" : s);

/**
 * The claim's current moment, or its event-day card. Null when there is nothing to score: a draft, a
 * claim that was replaced, a control test, or one about direction, where we do not know what luck gives.
 * `no` is the same moment for someone who said no: one side's "Called it" is the other's "Busted".
 */
export function momentOf(item: SiteClaim, eventDay = false, no = false): Moment | null {
  const s = item.score;
  if (!s || !isSize(item) || item.status === "Draft" || item.superseded_by) return null;
  const { slots } = liveSlots(item);
  const { layers } = layersOf(no ? slots.map(flipSlot) : slots);
  const rows = countedRows(item);
  const n = rows.length;
  const moves = rows.filter((r) => r.hit).length;
  const hits = no ? n - moves : moves;
  const d = dayOf(item);
  const ask = `${questionOf(item)}${no ? " This side says no." : ""}`;

  if (s.result) {
    const kind = no ? FLIP[s.result] : s.result;
    const luck = {
      called_it: `Luck alone gives ${s.called_it} or more ${luckOdds(s.luck)}.`,
      busted: `Luck alone gives ${s.busted} or fewer ${luckOdds(s.luck)}.`,
      too_close: `Luck alone lands in between about ${Math.round((1 - 2 * s.luck) * 10)} times in 10.`,
    }[kind];
    const line = `${no ? "This side said no. " : ""}${cap(market(item))} ${moved(item)} on ${moves} of ${n} ${d.many}. Ordinary days would score ${ordinaryScore(n)}. ${luck}`;
    return { kind, headline: `${SCORE_LABEL[kind]}.`, line, layers };
  }
  if (eventDay) return { kind: "day", headline: `${d.name}.`, line: `Will ${market(item)} ${claimParts(item).should} this time?${no ? " This side says no." : ""} We'll know after ${claimParts(item).within}.`, layers };
  if (n === 0) return { kind: "locked", headline: "Locked in.", line: `${ask} ${cap(word(s.needed))} of them will decide.`, layers };
  if (n === 1) {
    const value = rows[0]!.value;
    const size = value === null ? ask : `${no ? "This side says no. " : ""}After the ${d.news}, ${sizeText(item, value, market(item))}.`;
    return { kind: "result", headline: `${hits} for 1.`, line: `${size} An ordinary day would score that about half the time.`, layers };
  }
  const left = s.needed - n;
  const start = left === n ? "Halfway there" : `${cap(word(left))} to go`;
  return { kind: "running", headline: `${hits} of ${n}.`, line: `${ask} ${start}. ${cap(word(n))} ordinary days would score ${ordinaryScore(n)}.`, layers };
}

/** Whether today, in New York, is one of the claim's scheduled event days that has no result yet. */
export function isEventDay(item: SiteClaim, now = new Date()): boolean {
  if (!(item.claim.event_type in DAY)) return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
  return item.forward_log.some((f) => f.event_date === today && f.status !== "graded");
}
export const hasEventDays = (item: SiteClaim) => item.claim.event_type in DAY && !item.score?.result;

/** Whether an event is close enough that its day may come before the site is built again. */
export const eventSoon = (item: SiteClaim, now = new Date()) =>
  hasEventDays(item) && item.forward_log.some((f) => f.status !== "graded" && Math.abs(Date.parse(f.event_date) - now.getTime()) < 4 * 86_400_000);
