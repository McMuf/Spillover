import { checkHeard, clean, hear, settle, type Draft, type Reading } from "./hunch";
import type { PicksConfig } from "./picksConfig";

/** Reads a hunch with the AI when there is one, and by the fixed rules when there is not or it does not answer. */
export async function readHunch(text: string, server: string = __HUNCH__, get: typeof fetch = fetch): Promise<{ reading: Reading; by: "ai" | "rules" }> {
  const hunch = clean(text);
  if (server) {
    try {
      const res = await get(`${server}/interpret`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hunch }), signal: AbortSignal.timeout(7_000) });
      const heard = res.ok ? checkHeard(((await res.json()) as { heard?: unknown }).heard) : null;
      if (heard) return { reading: settle(heard), by: "ai" };
    } catch {
      // Down, slow or used up for today: the rules below answer instead.
    }
  }
  return { reading: settle(hear(hunch)), by: "rules" };
}

export interface Suggestion {
  kind: "idea" | "cannot";
  /** Short codes from our own lists, never the words someone typed. */
  what: string;
  versions: number;
  /** Only when the person rewrote it. */
  falsifier: string | null;
}

export const draftCode = (d: Draft): string => [d.news, d.market, d.side, d.days, d.versus ? "market" : "own"].join("|");
export const snagCode = (r: Reading): string => [r.heard.news, r.heard.market, r.heard.side, r.snag].join("|");

export const canSuggest = (config: PicksConfig | null = __PICKS__): boolean => config !== null;

/** Saves an idea for the maintainers. No account, and nothing about who asked. */
export async function suggest(s: Suggestion, config: PicksConfig | null = __PICKS__, get: typeof fetch = fetch): Promise<void> {
  if (!config) throw new Error("there is nowhere to save ideas");
  const res = await get(`${config.url}/rest/v1/rpc/suggest`, {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify(s),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`the database answered ${res.status}`);
}
