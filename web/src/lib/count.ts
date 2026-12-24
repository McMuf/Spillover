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

/** Someone can ask not to be counted. The choice is kept in their browser. */
const QUIET = "spillover-uncounted";
export function isCounted(): boolean {
  try {
    return window.localStorage.getItem(QUIET) === null;
  } catch {
    return true;
  }
}
export function setCounted(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(QUIET);
    else window.localStorage.setItem(QUIET, "1");
  } catch {
    // Storage is blocked, so there is nowhere to keep the choice.
  }
}

function send(code: string, query: Record<string, string>): void {
  if (!code || navigator.webdriver || window.self !== window.top || !isCounted()) return; // off, a robot, a framed page, or someone who said no
  const address = new URL(`https://${code}.goatcounter.com/count`);
  for (const [k, v] of Object.entries({ ...query, rnd: Math.random().toString(36).slice(2) })) address.searchParams.set(k, v);
  new Image().src = address.href;
}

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
  if (!code || !isCounted()) return;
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
