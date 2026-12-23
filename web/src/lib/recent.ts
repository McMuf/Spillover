import type { Lookup, SiteData } from "../generated/site";
import { findLookup } from "./lookup";

/** The lookup pages someone opened last. Kept in this browser only; nothing is ever sent anywhere. */
const KEY = "spillover-recent";
const KEEP = 4;

function read(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function remember(l: Pick<Lookup, "report" | "market">): void {
  const id = `${l.report}/${l.market}`;
  try {
    window.localStorage.setItem(KEY, JSON.stringify([id, ...read().filter((x) => x !== id)].slice(0, KEEP)));
  } catch {
    // Storage is blocked or full: the list is a convenience, so nothing else changes.
  }
}

export function recentLookups(site: SiteData): Lookup[] {
  return read().flatMap((id) => {
    const [report, market] = id.split("/");
    return findLookup(site, report, market) ?? [];
  });
}

export function forgetRecent(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
