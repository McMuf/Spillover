/**
 * How many visits so far, as GoatCounter writes it ("1,234"), or null when it cannot be had: counting is off,
 * the public count is switched off in GoatCounter's settings, or the reply is not a number. Before the first
 * visit GoatCounter answers "not found" with a count of 0. The answer may be up to four hours old.
 *
 * Asked while the site is built (vite.config.ts), never by a reader's browser: many browsers block visit
 * counters, and the number would be missing for all of them.
 */
export async function visitTotal(code: string, get: typeof fetch = fetch): Promise<string | null> {
  if (!code) return null;
  try {
    const res = await get(`https://${code}.goatcounter.com/counter/visit.json?start=2026-12-23`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok && res.status !== 404) return null;
    const { count } = (await res.json()) as { count?: unknown };
    return typeof count === "string" && /^\d[\d\s.,'’]*$/.test(count) ? count.trim() : null;
  } catch {
    return null;
  }
}
