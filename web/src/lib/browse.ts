import type { SiteClaim, SiteData } from "../generated/site";
import { instrumentName } from "./brands";
import { claimParts, nextDate, STAGES, stageOf, WAYS, wayOf } from "./card";
import { categoryOf, liveClaims, shortHeadline } from "./plain";

/** What the Browse page shows for an address. Every filter lives in the address, so a view can be shared. */

export const CONTROL = "Control test";

/** What each topic's claims are testing, in one line. */
export const TOPIC_LINE: Record<string, string> = {
  "Fed & Macro": "Do markets move more than usual around Fed decisions, inflation reports and jobs reports?",
  Earnings: "How do markets move after companies report results that beat or miss expectations, or change their outlook?",
  "AI & Tech": "How do markets move after big technology companies change what they spend?",
  Crypto: "How do prices move after a batch of locked tokens is released?",
  Deals: "How do markets move after a big acquisition or a big company's first day of trading?",
  Regulation: "How do markets move after a regulator acts against a company?",
  Leadership: "How do markets move after a CEO or CFO leaves?",
  "Price moves": "What happens after a stock makes an unusually large move?",
  Filings: "How do markets move after a company files bad news, such as a cyber attack or a bankruptcy?",
  [CONTROL]: "Random days, when nothing should show up. If something did, our method would be finding patterns that are not there.",
  Markets: "How do markets move after other kinds of news?",
};

export type FilterKey = "topic" | "market" | "direction" | "stage";
export interface Filter {
  key: FilterKey;
  label: string;
  options: { value: string; label: string }[];
}

const valueOf = (key: FilterKey, c: SiteClaim, site: SiteData): string =>
  key === "topic" ? categoryOf(c.claim.event_type) : key === "market" ? c.claim.instrument.symbol : key === "direction" ? wayOf(c) : stageOf(c, site);

const isControl = (c: SiteClaim) => categoryOf(c.claim.event_type) === CONTROL;

/** Every word a reader might search a claim by. */
const words = (c: SiteClaim) => {
  const p = claimParts(c);
  return [c.claim.id, c.claim.statement, c.claim.instrument.symbol, instrumentName(c.claim.instrument.symbol), shortHeadline(c), categoryOf(c.claim.event_type), p.when, p.should].join(" ").toLowerCase();
};

export interface Browse {
  filters: Filter[];
  groups: { topic: string; line: string; claims: SiteClaim[] }[];
  shown: number;
  total: number;
  /** Whether control tests are included, and how many there are. */
  control: boolean;
  controls: number;
  filtered: boolean;
}

export function browse(site: SiteData, params: URLSearchParams): Browse {
  const every = liveClaims(site);
  const control = params.get("control") === "1" || params.get("topic") === CONTROL;
  const pool = every.filter((c) => control || !isControl(c));
  const q = (params.get("q") ?? "").trim().toLowerCase();

  // Only choices that lead somewhere, in a fixed order.
  const present = (key: FilterKey) => new Set(pool.map((c) => valueOf(key, c, site)));
  const listed = (key: FilterKey, all: { key: string; label: string }[]) => {
    const has = present(key);
    return all.filter((o) => has.has(o.key)).map((o) => ({ value: o.key, label: o.label }));
  };
  const topics = [...present("topic")].sort(topicOrder(pool));
  const filters: Filter[] = [
    { key: "topic", label: "Topic", options: topics.map((t) => ({ value: t, label: t })) },
    { key: "market", label: "Market", options: [...present("market")].map((s) => ({ value: s, label: instrumentName(s) })).sort((a, b) => a.label.localeCompare(b.label)) },
    { key: "direction", label: "Direction", options: listed("direction", WAYS) },
    { key: "stage", label: "Stage", options: listed("stage", STAGES) },
  ];

  const shown = pool.filter((c) => filters.every(({ key }) => !params.get(key) || valueOf(key, c, site) === params.get(key)) && q.split(/\s+/).every((w) => words(c).includes(w)));
  const next = (c: SiteClaim) => nextDate(c, site) ?? "9999";
  const groups = topics
    .map((topic) => ({
      topic,
      line: TOPIC_LINE[topic] ?? TOPIC_LINE.Markets!,
      claims: shown.filter((c) => categoryOf(c.claim.event_type) === topic).sort((a, b) => next(a).localeCompare(next(b)) || shortHeadline(a).localeCompare(shortHeadline(b))),
    }))
    .filter((g) => g.claims.length > 0);
  return {
    filters,
    groups,
    shown: shown.length,
    total: pool.length,
    control,
    controls: every.filter(isControl).length,
    filtered: q !== "" || filters.some((f) => params.get(f.key)),
  };
}

/** Topics with the most claims first; control tests always last. */
function topicOrder(pool: SiteClaim[]) {
  const n = (t: string) => pool.filter((c) => categoryOf(c.claim.event_type) === t).length;
  return (a: string, b: string) => Number(a === CONTROL) - Number(b === CONTROL) || n(b) - n(a) || a.localeCompare(b);
}
