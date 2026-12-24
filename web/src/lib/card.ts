import type { Bar } from "../components/MiniBars";
import type { SiteClaim, SiteData } from "../generated/site";
import { NAME_BY_SYMBOL } from "./brands";
import { claimPath } from "./paths";
import { eventLabel, shortName } from "./plain";

/** The words and counts on a claim card. Fixed rules from the engine's numbers; no AI writes them. */

/** Shorter than the full event label, for the events that come up most. */
const WHEN: Record<string, string> = {
  FOMC_DECISION: "the Fed announces rates",
  CPI_RELEASE: "the inflation report comes out",
  JOBS_REPORT: "the jobs report comes out",
  RANDOM_DATE: "a day picked at random comes along",
};

export interface ClaimParts {
  when: string;
  /** With "the" split off where the name takes one, so the sentence can set it apart. */
  the: string;
  market: string;
  should: string;
  within: string;
}

/** The claim as one sentence in four parts: When [..], the [..] should [..] within [..]. */
export function claimParts(item: SiteClaim): ClaimParts {
  const c = item.claim;
  const who = c.trigger_entities.filter((e) => e !== "NONE" && !(c.event_type in WHEN)).map((e) => NAME_BY_SYMBOL[e] ?? e);
  const name = shortName(c.instrument.symbol);
  const beyond = c.baseline === "factor_only";
  const days = Number(/^\+(\d+)_trading_day/.exec(c.window.end)?.[1] ?? 1) + 1;
  return {
    when: `${WHEN[c.event_type] ?? eventLabel(c.event_type)}${who.length ? ` (${who.join(" or ")})` : ""}`,
    the: name.startsWith("the ") ? "the " : "",
    market: name.replace(/^the /, ""),
    should:
      c.measure === "abs_excess_return"
        ? `move ${c.expected_sign === "negative" ? "less" : "more"} than ${beyond ? "the wider market explains" : "usual"}`
        : `${c.expected_sign === "positive" ? "rise" : "fall"} more than ${beyond ? "the wider market explains" : "usual"}`,
    within: `${days} trading days`,
  };
}

export type Stage = "waiting" | "collecting" | "finished" | "no-history";
export const STAGES: { key: Stage; label: string }[] = [
  { key: "no-history", label: "No history yet" },
  { key: "waiting", label: "Waiting for events" },
  { key: "collecting", label: "Collecting" },
  { key: "finished", label: "Finished" },
];

export function stageOf(item: SiteClaim, site: SiteData): Stage {
  if (item.status === "Supported" || item.status === "Not supported" || item.status === "Inconclusive") return "finished";
  if (claimPath(item, site).predictions.counted > 0) return "collecting";
  return item.backtest ? "waiting" : "no-history";
}

export type Way = "up" | "down" | "bigger";
export const WAYS: { key: Way; label: string }[] = [
  { key: "bigger", label: "Bigger moves" },
  { key: "up", label: "Up" },
  { key: "down", label: "Down" },
];
export const wayOf = (item: SiteClaim): Way => (item.claim.measure === "abs_excess_return" ? "bigger" : item.claim.expected_sign === "positive" ? "up" : "down");

export interface PastBars {
  bars: Bar[];
  /** True when bars grow both ways from the middle (up and down claims), false when they stand on the floor (sizes). */
  centered: boolean;
  /** For screen readers, who cannot see the bars, and only where we know what ordinary days would give. */
  count: string | null;
}

/**
 * One bar per past event, oldest first. For "bigger move" claims the height is the move's rank among
 * ordinary days, so half of them would pass the middle by chance. For up and down claims it is the move
 * itself, on the side the claim says when it points up. Green: went the way the claim says.
 */
export function pastBars(item: SiteClaim): PastBars {
  const c = item.claim;
  const sign = c.expected_sign === "negative" ? -1 : 1;
  const events = [...(item.backtest?.events ?? [])].sort((a, b) => a.event_date.localeCompare(b.event_date));
  const size = c.measure === "abs_excess_return";
  const top = Math.max(...events.map((e) => Math.abs(e.value)), 1e-9);
  const bars = events.map((e) => ({ level: size ? e.value + 0.5 : 0.5 + (e.value * sign) / top / 2, over: e.value * sign > 0 }));
  return { bars, centered: !size, count: size ? `${bars.filter((b) => b.over).length} of ${bars.length} were bigger than on a normal day. By chance, about half would be.` : null };
}

export type Slot = "hit" | "miss" | "empty";

/** The results that count, in the order the events happened. The engine decides which ones do. */
export const countedRows = (item: SiteClaim) => item.forward_log.filter((f) => f.counted).sort((a, b) => a.event_date.localeCompare(b.event_date));

/** One slot per event the claim needs, filled in order, and the count in words. */
export function liveSlots(item: SiteClaim): { slots: Slot[]; said: string } {
  const needed = item.claim.success.min_forward_events;
  const rows = countedRows(item);
  const slots = Array.from({ length: needed }, (_, i): Slot => (i >= rows.length ? "empty" : rows[i]!.hit ? "hit" : "miss"));
  const hits = rows.filter((r) => r.hit).length;
  const ordinary = item.claim.measure === "abs_excess_return" ? "; ordinary days go that way about half the time" : "";
  const said = rows.length === 0 ? `None of ${needed} results in yet.` : `${rows.length} of ${needed} results in, ${hits} went as claimed${ordinary}.`;
  return { slots, said };
}

/** Most layers the basin draws. A claim that needs more events than this gets several to a layer. */
const MAX_LAYERS = 12;

/**
 * The basin's layers from the bottom up, and which layer each counted result is in. A layer holding
 * several events appears once they are all in, solid when more than half went as claimed.
 */
export function layersOf(slots: Slot[]): { layers: Slot[]; perLayer: number } {
  const perLayer = Math.ceil(slots.length / MAX_LAYERS);
  const layers: Slot[] = [];
  for (let i = 0; i < slots.length; i += perLayer) {
    const group = slots.slice(i, i + perLayer);
    layers.push(group.includes("empty") ? "empty" : group.filter((x) => x === "hit").length * 2 > group.length ? "hit" : "miss");
  }
  return { layers, perLayer };
}

/** "21 Nov 2026", the day the claim was locked, or null for a draft. */
export function lockedOn(item: SiteClaim): string | null {
  const at = item.claim.registered_at;
  return /^\d{4}-/.test(at) ? shortDate(at.slice(0, 10)) : null;
}

export function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/** The claim's next scheduled event, from the calendar of upcoming events. */
export function nextDate(item: SiteClaim, site: SiteData): string | null {
  const dates = site.upcoming.filter((u) => u.claim_ids.includes(item.claim.id)).map((u) => u.date);
  return dates.sort()[0] ?? null;
}
