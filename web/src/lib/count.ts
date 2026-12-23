import type { Lookup } from "../generated/site";

/**
 * Visit counts, without cookies and without an outside script. A view asks GoatCounter for a 1 by 1
 * image whose address names the page (https://www.goatcounter.com/help/pixel). GoatCounter keeps totals
 * per page, not visitors, so it cannot say whether anyone came back. This browser works that out for
 * itself and sends two bare events, each at most once per browser: a first lookup, and a lookup of something new on
 * a later day. What was looked at, and when, stays here.
 *
 * Off unless the build is given a GoatCounter site code (the repository variable GOATCOUNTER_CODE).
 */
export const COUNTER = __COUNTER__;

const KEY = "spillover-lookups";
const VISIT = "visit";
const FIRST = "first-lookup";
const RETURN = "new-lookup-on-a-later-day";

function send(code: string, query: Record<string, string>): void {
  if (!code || navigator.webdriver || window.self !== window.top) return; // off, a robot, or a framed page
  const address = new URL(`https://${code}.goatcounter.com/count`);
  for (const [k, v] of Object.entries({ ...query, rnd: Math.random().toString(36).slice(2) })) address.searchParams.set(k, v);
  new Image().src = address.href;
}

/** The day visits began to be counted. */
export const COUNTED_SINCE = "2026-12-23";

/** Count one page view. Only the page's path and title are sent, never what follows a "?". */
export function countView(path: string, title: string, code = COUNTER): void {
  send(code, { p: path, t: title });
}

/**
 * Count one visit to the site. GoatCounter counts the same name once per reader every 8 hours, however often
 * it is sent, so this is visits; its own site total adds up every page a reader opens.
 */
export function countVisit(code = COUNTER): void {
  send(code, { p: VISIT, e: "true" });
}

/**
 * How many visits so far, as GoatCounter writes it ("1,234"), or null when it cannot be had: counting is off,
 * the public count is switched off in GoatCounter's settings, or the reply is not a number. Before the first
 * visit GoatCounter answers "not found" with a count of 0. The answer may be up to four hours old; the hour in
 * the address, which GoatCounter ignores, keeps an old refusal from being repeated for longer than that hour.
 */
export async function visitTotal(code = COUNTER, now = Date.now()): Promise<string | null> {
  if (!code) return null;
  try {
    const hour = Math.floor(now / 3_600_000);
    const res = await fetch(`https://${code}.goatcounter.com/counter/${VISIT}.json?start=${COUNTED_SINCE}&hour=${hour}`);
    if (!res.ok && res.status !== 404) return null;
    const { count } = (await res.json()) as { count?: unknown };
    return typeof count === "string" && /^\d[\d\s.,'’]*$/.test(count) ? count.trim() : null;
  } catch {
    return null;
  }
}

interface Seen {
  first: string; // the day of the first lookup, in the reader's own time
  pages: string[]; // pairings looked up on that day
  returned: boolean;
}

function read(): Seen | null {
  try {
    const x = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Seen> | null;
    return x && typeof x.first === "string" && Array.isArray(x.pages) ? { first: x.first, pages: x.pages, returned: x.returned === true } : null;
  } catch {
    return null;
  }
}

/** The local date as 2026-12-23. */
const day = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/** Count a first lookup, and later whether the same browser looked up something new on another day. */
export function countLookup(l: Pick<Lookup, "report" | "market">, now = new Date(), code = COUNTER): void {
  if (!code) return;
  const page = `${l.report}/${l.market}`;
  const today = day(now);
  const seen = read();
  if (seen && (seen.returned || seen.pages.includes(page))) return;
  const next: Seen = !seen
    ? { first: today, pages: [page], returned: false }
    : today > seen.first
      ? { ...seen, returned: true }
      : { ...seen, pages: [...seen.pages, page] };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return; // without storage every lookup would look like a first one, so count none
  }
  if (!seen) send(code, { p: FIRST, e: "true" });
  else if (next.returned) send(code, { p: RETURN, e: "true" });
}
