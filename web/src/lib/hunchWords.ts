import type { Preview, SiteData } from "../generated/site";
import type { ClaimForm } from "./claimForm";
import { suggestedFalsifier, venueFor, type Direction } from "./claimGuide";
import { longDate } from "./lookup";
import { canCompare, type Days, type Draft, type Market, type News, type Reading, type Side, type Snag } from "./hunch";
import { chanceText } from "./score";

/**
 * The words on the hunch page, put together by fixed rules from the engine's numbers. No AI writes them. They
 * say what happened after the news, never that the news caused it.
 */

interface NewsWords {
  type: string;
  who: string;
  /** "When …" */
  when: string;
  many: string;
  tab: string;
}
export const NEWS_WORDS: Record<News, NewsWords> = {
  fed: { type: "FOMC_DECISION", who: "FED", when: "the Fed announces a decision", many: "Fed decisions", tab: "Fed decisions" },
  cpi: { type: "CPI_RELEASE", who: "BLS", when: "the inflation report comes out", many: "inflation reports", tab: "Inflation reports" },
  jobs: { type: "JOBS_REPORT", who: "BLS", when: "the jobs report comes out", many: "jobs reports", tab: "Jobs reports" },
  ipo: { type: "MEGA_TECH_IPO", who: "NEW_LISTING", when: "a big tech company starts trading", many: "big tech listings", tab: "Big tech listings" },
};
export const MARKET_WORDS: Record<Market, { symbol: string; name: string; tab: string }> = {
  sp500: { symbol: "SPX", name: "the S&P 500", tab: "The S&P 500" },
  nasdaq: { symbol: "NASDAQ", name: "the Nasdaq", tab: "The Nasdaq" },
  // One of anything, so every sentence can say "goes up".
  chips: { symbol: "SOX", name: "the chip sector", tab: "Chip stocks" },
  cyber: { symbol: "NQCYBR", name: "the cybersecurity sector", tab: "Cybersecurity stocks" },
  ai: { symbol: "NQROBO", name: "the AI and robotics sector", tab: "AI and robotics stocks" },
  dollar: { symbol: "USD", name: "the US dollar", tab: "The US dollar" },
  yen: { symbol: "USDJPY", name: "the dollar against the yen", tab: "The dollar against the yen" },
};
/** `should` reads on into `versusWords`: "go up" + "more than usual". */
export const SIDE_WORDS: Record<Side, { should: string; tab: string }> = {
  up: { should: "go up", tab: "It goes up" },
  down: { should: "go down", tab: "It goes down" },
  bigger: { should: "move, up or down,", tab: "It moves a lot, either way" },
  same: { should: "do nothing special,", tab: "Nothing special" },
};
export const versusWords = (side: Side): { own: string; market: string } =>
  side === "same" ? { own: "compared with a normal day,", market: "compared with the wider market," } : { own: "more than usual", market: "more than the wider market explains" };
export const DAYS_WORDS: Record<Days, { within: string; stretch: string }> = {
  1: { within: "by the next trading day", stretch: "two-day" },
  4: { within: "within a week", stretch: "one-week" },
  20: { within: "within a month", stretch: "one-month" },
};
const THAN = { own: "than on a normal day", market: "than the wider market explains" };

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const size = (d: Draft) => d.side === "bigger" || d.side === "same";

/** The hunch as one plain sentence. */
export function sentence(d: Draft): string {
  const does = { up: "goes up more", down: "goes down more", bigger: "moves more", same: "moves no more" }[d.side];
  return `When ${NEWS_WORDS[d.news].when}, ${MARKET_WORDS[d.market].name} ${does} than ${d.versus ? "the wider market explains" : "usual"} ${DAYS_WORDS[d.days].within}.`;
}

export function findPreview(site: SiteData, d: Draft): Preview | undefined {
  const measure = size(d) ? "abs_excess_return" : "abnormal_return";
  return site.previews.find(
    (p) => p.event_type === NEWS_WORDS[d.news].type && p.symbol === MARKET_WORDS[d.market].symbol && p.end_offset === d.days && p.measure === measure && p.baseline === (d.versus ? "factor_only" : "constant_mean"),
  );
}

export interface Answer {
  /** "29 of 46", or null when nothing can be counted. */
  count: [number, number] | null;
  words: string;
  label: string;
  clear: boolean;
  detail: string;
  /** How it sits with what the person thinks. */
  fit: string | null;
}

const monthYear = (iso: string) => longDate(iso).replace(/ \d+,/, "");

export function answerTo(d: Draft, p: Preview | undefined): Answer {
  const { name } = MARKET_WORDS[d.market];
  const { many } = NEWS_WORDS[d.news];
  if (!p || p.n_counted === 0) {
    const why =
      p && d.days > 1
        ? `Over ${d.days === 20 ? "a month" : "a week"}, other big reports always come out in the same days, so what follows ${many} cannot be told apart. Try a shorter time.`
        : `We have no past ${many} that can be measured for ${name} yet.`;
    return { count: null, words: why, label: "Cannot tell", clear: false, detail: "", fit: null };
  }
  const n = p.n_counted;
  const over = d.side === "down" ? p.n_under : p.n_over;
  const typical = p.typical === null ? null : d.side === "down" ? 1 - p.typical : p.typical;
  const since = p.since ? ` since ${monthYear(p.since)}` : "";
  const half = Math.round(n / 2);
  const did = size(d) ? `moved more ${d.versus ? THAN.market : THAN.own}` : d.versus ? `did ${d.side === "up" ? "better" : "worse"} ${THAN.market}` : d.side === "up" ? "rose" : "fell";
  const lead = `${upper(name)} ${did} ${d.days === 1 ? "after" : d.days === 4 ? "in the week after" : "in the month after"} ${over} of ${n} ${many}${since}`;
  const usual = typical === null ? "" : ` Over ordinary ${DAYS_WORDS[d.days].stretch} stretches it ${d.side === "up" ? "rises" : "falls"} ${Math.round(typical * 100)}% of the time.`;
  const words = size(d) || d.versus ? `${lead}. Ordinary days would give about ${half}.` : `${lead} (${Math.round((over / n) * 100)}%).${usual}`;

  if (p.verdict === "too_few") return { count: [over, n], words, label: "Too few to say", clear: false, detail: `Only ${n} ${many} can be counted so far.`, fit: null };
  const more = size(d) ? ["Bigger moves than usual", "Smaller moves than usual"] : d.versus ? ["Better than the market explains", "Worse than the market explains"] : ["Higher than usual", "Lower than usual"];
  if (p.verdict === "too_close") {
    const alone = p.ci_lo !== null && p.ci_hi !== null && (p.ci_lo > 0 || p.ci_hi < 0);
    return {
      count: [over, n],
      words,
      label: "Too close to call",
      clear: false,
      detail: alone ? `It looks different on its own, but we can check ${p.checked} questions like this one, so it could be chance.` : "The difference is small enough to be chance.",
      fit: d.side === "same" ? "No clear difference is what you expected. It is not proof: a small one could still be hiding." : "The past does not settle your hunch either way.",
    };
  }
  const above = p.verdict === "above";
  const agrees = d.side === "up" || d.side === "bigger" ? above : d.side === "down" ? !above : false;
  return {
    count: [over, n],
    words,
    label: more[above ? 0 : 1]!,
    clear: true,
    detail: `The difference is larger than chance would usually give, even after allowing for the ${p.checked} questions we can check.`,
    fit: agrees || (d.side === "same" && !above) ? "The past fits your hunch." : "The past goes against your hunch.",
  };
}

/** The chart beside the answer. Bars that went the way the person thinks are the bright ones. */
export function bars(d: Draft, p: Preview): { level: number; over: boolean }[] {
  return p.levels.map((level) => ({ level, over: d.side === "down" ? level < 0.5 : level > 0.5 }));
}

/** Can new events ever settle it? Not when other scheduled news always falls in the same days. */
export const canSettle = (p: Preview | undefined): boolean => !!p && p.n_counted > 0;

/** Who a scheduled kind of news is about, so nobody has to know the code for it. */
export const whoFor = (eventType: string): string => Object.values(NEWS_WORDS).find((n) => n.type === eventType)?.who ?? "";

/** How likely eight new events are to settle it, for someone about to suggest it. */
export function chanceFor(d: Draft, p: Preview | undefined): string | null {
  if (!p?.chance) return null;
  const pointsUp = (p.mean ?? 0) > 0;
  const wantsUp = d.side !== "down";
  return chanceText({ ...p.chance, points_as_claimed: pointsUp === wantsUp });
}

/** Why it cannot be tested as written, and what is shown instead. */
export function snagWords(r: Reading): { title: string; why: string } {
  const news = r.draft ? NEWS_WORDS[r.draft.news].many : "news";
  const none = "We have no price history for that yet.";
  const have = "We have prices for the S&P 500, the Nasdaq, three industries (chips, cybersecurity, AI and robotics), the dollar and the yen.";
  const T: Record<Snag, [string, string]> = {
    nothing: ["We could not find a hunch in that", "Say which news and which market, such as “the Nasdaq jumps on inflation days”."],
    once: ["That is about one day", `One day can never show a pattern. We can check what happened after every past time.`],
    outcome: ["We can't split them by result yet", `Our record says when ${news} came out, not how they turned out. We can check all of them together.`],
    stock: ["We can't test single companies yet", have],
    company: ["We can't test company news yet", "We have no price history for single companies."],
    trend: ["That is a slow change, not one day's news", "It has no date, so there is no “before” and “after” to compare. News with a date can be checked."],
    crypto: ["We can't test crypto yet", none],
    oil: ["We can't test oil yet", none],
    gold: ["We can't test metals yet", none],
    bonds: ["We can't test bonds or mortgages yet", none],
    other_market: ["We can't test that market yet", have],
    other_news: ["We can't test that kind of news yet", "It needs a reliable list of every past time it happened, and we do not have one."],
    longer: ["That is too long to test", "Over many months, so much else happens that one piece of news cannot be told apart."],
    before: ["We can't test the time before the news", "Our record covers what happens after it."],
  };
  const [title, why] = T[r.snag ?? "nothing"];
  return { title, why };
}

export const ASK: Record<"news" | "market" | "side", string> = {
  news: "Which news?",
  market: "Which market?",
  side: "What do you think happens?",
};

/** The same questions, when their own news cannot be tested and one of ours is offered instead. */
export const askInstead = (part: "news" | "market" | "side", r: Reading): string => {
  const known = MARKET_WORDS[r.heard.market as Market];
  return part === "news" ? `How ${known ? known.name : "a market"} moved after` : part === "market" ? "And which market" : ASK[part];
};

/* ---- The same idea as a claim, so the Lab form and this page always hold the same thing. ---- */

const DIRECTION: Record<Side, Direction> = { up: "up", down: "down", bigger: "swing", same: "swing" };

/** A claim states the bold side, so a hunch that nothing happens is the other side of "moves more than usual". */
const asClaim = (d: Draft) => sentence({ ...d, side: d.side === "same" ? "bigger" : d.side });

/** Fill the claim form from a draft. Words the person wrote themselves are kept; the ones written here follow along. */
export function toForm(d: Draft, f: ClaimForm, was: Direction): { form: ClaimForm; direction: Direction } {
  const symbol = MARKET_WORDS[d.market].symbol;
  const direction = DIRECTION[d.side];
  const before = fromForm(f, was, false);
  const ours = (text: string, written: string | null) => !text.trim() || text === written;
  return {
    direction,
    form: {
      ...f,
      statement: ours(f.statement, before && asClaim(before)) ? asClaim(d) : f.statement,
      eventType: NEWS_WORDS[d.news].type,
      entities: NEWS_WORDS[d.news].who,
      symbol,
      venue: venueFor(symbol),
      windowEnd: d.days === 1 ? "+1_trading_day" : `+${d.days}_trading_days`,
      baseline: d.versus ? "factor_only" : "constant_mean",
      falsifier: ours(f.falsifier, suggestedFalsifier(f.symbol, was, f.minEvents)) ? suggestedFalsifier(symbol, direction, f.minEvents) : f.falsifier,
    },
  };
}

/** A form as a draft, or null when it asks something this page has no words for. `doubt`: they expect nothing special. */
export function fromForm(f: ClaimForm, direction: Direction, doubt: boolean): Draft | null {
  const news = (Object.keys(NEWS_WORDS) as News[]).find((n) => NEWS_WORDS[n].type === f.eventType);
  const market = (Object.keys(MARKET_WORDS) as Market[]).find((m) => MARKET_WORDS[m].symbol === f.symbol.trim());
  const days = Number(/^\+(\d+)_/.exec(f.windowEnd)?.[1]) as Days;
  const versus = f.baseline === "factor_only";
  if (!news || !market || !(days in DAYS_WORDS) || (versus && !canCompare(market))) return null;
  if (f.basket.trim() || f.factors.trim() || "factor" in f.kept || f.reportedBy.length || direction === "calm") return null;
  return { news, market, days, versus, side: direction === "swing" ? (doubt ? "same" : "bigger") : direction };
}
