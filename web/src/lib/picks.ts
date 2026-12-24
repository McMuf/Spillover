import type { SiteClaim, SiteData } from "../generated/site";
import { countedRows } from "./card";
import { momentOf, ordinaryScore } from "./moments";

/**
 * A person's picks, scored in their own browser. Results always come from the public record, never from
 * the database that keeps the picks.
 */

export type Side = "yes" | "no";
export const other = (s: Side): Side => (s === "yes" ? "no" : "yes");
export const isSide = (s: unknown): s is Side => s === "yes" || s === "no";

export interface Pick {
  id: number;
  claim_id: string;
  side: Side;
  /** Both from the database's clock. */
  picked_at: string;
  ended_at: string | null;
}

/** Open to picks: a live claim whose score means something, with results still to come. */
export const canPick = (item: SiteClaim) => momentOf(item) !== null && !item.score?.result;

/** Still waiting for results: not stopped, and the claim has no answer yet. */
export const isPending = (pick: Pick, item: SiteClaim) => !pick.ended_at && canPick(item);

/** The date in New York, where the markets and reports are. */
export const newYorkDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));

export interface Score {
  n: number;
  hits: number;
}

/**
 * The results a pick earned: events on a later day than the pick, up to the day it ended. Not the same
 * day, because each move is measured from the close before the event. When someone switches sides, an
 * event on that day therefore belongs to the old pick, and never to both.
 */
export function resultsFor(item: SiteClaim, pick: Pick) {
  const from = newYorkDay(pick.picked_at);
  const to = pick.ended_at ? newYorkDay(pick.ended_at) : "9999";
  return countedRows(item).filter((r) => r.event_date > from && r.event_date <= to);
}

export function scoreOf(item: SiteClaim, pick: Pick): Score {
  const rows = resultsFor(item, pick);
  return { n: rows.length, hits: rows.filter((r) => r.hit === (pick.side === "yes")).length };
}

/** The side more of the claim's past events were on, using only events from before it was locked. */
export function commonSide(item: SiteClaim): Side {
  const past = (item.backtest?.events ?? []).filter((e) => e.event_date < item.claim.registered_at.slice(0, 10));
  return past.filter((e) => e.value > 0).length * 2 >= past.length ? "yes" : "no";
}

/** Results needed before someone's score is set against always picking the more common side. */
export const ENOUGH = 20;

export interface Total extends Score {
  /** What always picking the more common past side would have scored on the same events, once there are enough. */
  common: number | null;
}

export function totalOf(picks: Pick[], site: SiteData): Total {
  let n = 0;
  let hits = 0;
  let common = 0;
  for (const p of picks) {
    const item = site.claims.find((c) => c.claim.id === p.claim_id);
    if (!item) continue;
    const s = scoreOf(item, p);
    n += s.n;
    hits += s.hits;
    common += scoreOf(item, { ...p, side: commonSide(item) }).hits;
  }
  return { n, hits, common: n >= ENOUGH ? common : null };
}

/** Never a score without what ordinary days would give. */
export function scoreText({ n, hits }: Score): string {
  if (n === 0) return "No results since your pick yet.";
  return n === 1 ? `${hits} of 1. An ordinary day would score that about half the time.` : `${hits} of ${n}. The same number of ordinary days would score ${ordinaryScore(n)}.`;
}

export function commonText(t: Total): string {
  if (t.common === null) return `After ${ENOUGH} results, this also shows what always picking the more common past result would score. You have ${t.n}.`;
  return `Always picking the more common past result would have scored ${t.common} of ${t.n}.`;
}
