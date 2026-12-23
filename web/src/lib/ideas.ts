import type { SiteClaim, SiteData } from "../generated/site";
import type { ClaimForm } from "./claimForm";
import { liveClaims } from "./plain";

/** One claim per idea. The engine works out the key (engine/spillover/ideas.py); a draft uses the same rule. */

export function draftIdea(f: ClaimForm, taxonomy: SiteData["taxonomy"]): string {
  const origin = taxonomy.find((t) => t.name === f.eventType)?.origin;
  const who = f.entities.split(",").map((e) => e.trim()).filter(Boolean).sort();
  const days = /^\+(\d+)_trading_days?$/.exec(f.windowEnd)?.[1] ?? "";
  return [
    f.eventType,
    origin === "calendar" || origin === "control" ? "" : who.join("+"),
    `${f.venue.trim()}:${f.symbol.trim()}`,
    `+${days}`,
    f.measure === "abs_excess_return" ? "size" : "direction",
    f.baseline === "constant_mean" ? "own" : "MKT",
    [...f.reportedBy].sort().join("+"),
  ].join("|");
}

/** The live claim already testing what this draft would test, whichever way the draft points. */
export function existingClaim(f: ClaimForm, site: SiteData): SiteClaim | null {
  const key = draftIdea(f, site.taxonomy);
  return liveClaims(site).find((c) => c.idea === key) ?? null;
}

const subject = (idea: string) => idea.split("|").slice(0, 3).join("|");

/** Claims on the same event, companies and market with another window or measure. */
export function relatedClaims(item: SiteClaim, site: SiteData): SiteClaim[] {
  return liveClaims(site).filter((c) => c.idea !== item.idea && subject(c.idea) === subject(item.idea));
}
