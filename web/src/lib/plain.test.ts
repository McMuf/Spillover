import { describe, expect, it } from "vitest";
import type { SiteClaim } from "../generated/site";
import { makeBacktest, makeClaim, makePreview } from "../test-utils";
import { brandFor, instrumentName } from "./brands";
import { beforeTheNews, categoryOf, eventHeadline, eventLabel, eventTitle, outletsText, pastAnswer, relationText, shortHeadline, pastStat, whatPastDataSays, windowWords } from "./plain";

const withClaim = (c: Partial<SiteClaim["claim"]>): SiteClaim => {
  const base = makeClaim();
  return { ...base, claim: { ...base.claim, ...c } };
};

describe("plain-English helpers", () => {
  it("describes the window in words", () => {
    expect(windowWords("+1_trading_day")).toBe("the event day and the next trading day");
    expect(windowWords("+5_trading_days")).toBe("the event day and the next 5 trading days");
  });

  it("gives every taxonomy event a topic and a sentence", () => {
    for (const t of ["FOMC_DECISION", "RANDOM_DATE", "EARNINGS_BEAT", "TOKEN_UNLOCK", "FCF_TURNS_NEGATIVE"]) {
      expect(categoryOf(t)).not.toBe("Markets");
      expect(eventLabel(t)).not.toContain("_");
    }
    expect(categoryOf("SOMETHING_NEW")).toBe("Markets");
  });

  it("writes short headlines a non-specialist can read", () => {
    const fomc = withClaim({ event_type: "FOMC_DECISION", expected_sign: "positive", measure: "abs_excess_return", baseline: "constant_mean", instrument: { venue: "us_index", symbol: "SPX", basket: null } });
    expect(shortHeadline(fomc)).toBe("The S&P 500 moves more than usual after Fed rate decisions");
    const beyond = withClaim({ event_type: "CPI_RELEASE", expected_sign: "positive", measure: "abs_excess_return", baseline: "factor_only", instrument: { venue: "us_index", symbol: "NASDAQ", basket: null } });
    expect(shortHeadline(beyond)).toBe("The Nasdaq moves more than the wider market explains after inflation reports");
    const placebo = withClaim({ event_type: "RANDOM_DATE", instrument: { venue: "us_index", symbol: "NASDAQ", basket: null } });
    expect(shortHeadline(placebo)).toBe("Placebo: does the Nasdaq move on random days?");
    const down = withClaim({ event_type: "EARNINGS_MISS", expected_sign: "negative", instrument: { venue: "us_equity", symbol: "NVDA", basket: null } });
    expect(shortHeadline(down)).toBe("Nvidia lags the market after earnings misses");
  });

  it("keeps acronyms upper-case in event titles", () => {
    expect(eventTitle({ event_type: "FOMC_DECISION" })).toBe("FOMC decision");
    expect(eventHeadline({ event_type: "RANDOM_DATE", entities: ["NONE"] })).toMatch(/Placebo/);
  });

  it("names known instruments and falls back to the symbol", () => {
    expect(instrumentName("SPX")).toBe("S&P 500");
    expect(instrumentName("ZZZZ")).toBe("ZZZZ");
  });

  it("has a bundled company mark for common tickers and none for unknown ones", () => {
    expect(brandFor("AAPL")?.path.length).toBeGreaterThan(20);
    expect(brandFor("googl")?.title).toBe("Google");
    expect(brandFor("ZZZZ")).toBeUndefined();
  });
});

describe("what past events show", () => {
  const swing = (mean: number, ci_lo: number, ci_hi: number) => ({
    ...withClaim({ event_type: "FOMC_DECISION", expected_sign: "positive", measure: "abs_excess_return", baseline: "constant_mean", instrument: { venue: "us_index", symbol: "SPX", basket: null } }),
    backtest: makeBacktest({ n_effective: 46, mean, ci_lo, ci_hi }),
  });
  it("is too close to call when the range includes a normal day, and always gives the normal day's number", () => {
    const a = pastAnswer(swing(0.07, -0.01, 0.16), []);
    expect(a).toEqual({ number: "57%", about: "of normal days had a smaller move, on average. 50% is typical.", label: "Too close to call", sentence: "Across 46 past Fed rate decisions, the S&P 500's move was on average bigger than 57% of those on normal days. A typical day gives 50%.", clear: false });
  });
  it("names a side only when the whole range is on it", () => {
    expect(pastAnswer(swing(0.2, 0.1, 0.3), [])).toMatchObject({ label: "Bigger moves than usual", clear: true });
    expect(pastAnswer(swing(-0.2, -0.3, -0.1), [])).toMatchObject({ label: "Smaller moves than usual", clear: true });
  });
  it("agrees with the lookup and hunch pages, which allow for every question that was checked", () => {
    const item = swing(0.06, 0.01, 0.12);
    const strict = [makePreview({ verdict: "above", symbol: "USD" }), makePreview({ verdict: "too_close", checked: 12 })];
    expect(pastAnswer(item, strict)).toMatchObject({ label: "Too close to call", clear: false });
    expect(pastAnswer(item, strict)!.sentence).toContain("we checked 12 questions like this one, so it could be chance");
    expect(pastStat(item, strict)).toMatchObject({ dir: "flat", cls: "text-muted" });
    expect(whatPastDataSays(item, strict).detail).toContain("does not include the typical 50%, but");
    // Clear there too: nothing changes.
    expect(pastAnswer(item, [makePreview({ verdict: "above" })])).toMatchObject({ clear: true });
  });
  it("never says the news caused anything", () => {
    const words = [swing(0.2, 0.1, 0.3), swing(0.07, -0.01, 0.16), makeClaim()].flatMap((c) => [shortHeadline(c), whatPastDataSays(c, []).headline, whatPastDataSays(c, []).detail]);
    for (const w of words) expect(w).not.toMatch(/\b(because|caused?|drove|makes?|made)\b/i);
  });
  it("says so when there is no history", () => {
    expect(pastAnswer({ ...makeClaim(), backtest: null }, [])).toBeNull();
  });
});

describe("second-order links, outlets and the days before the news", () => {
  it("says how the market relates to the company in the news", () => {
    const item = makeClaim();
    item.claim = { ...item.claim, trigger_entities: ["NVDA"], instrument: { venue: "us_equity", symbol: "TSM", basket: null }, relation: "supplier" };
    expect(relationText(item)).toMatch(/is a supplier of/);
    expect(relationText(makeClaim())).toBeNull();
  });

  it("lists the outlets a claim counts", () => {
    const item = makeClaim();
    item.claim = { ...item.claim, reported_by: ["reuters.com", "ft.com"] };
    expect(outletsText(item)).toBe("reuters.com, ft.com");
  });

  it("describes a move that came before the news, and says it is never graded", () => {
    const item = makeClaim("clm_demo_v1", {
      backtest: makeBacktest({
        priced_in: { pre_days: 5, n_events: 12, mean: -0.02, ci_lo: -0.03, ci_hi: -0.01, event_mean: -0.01, share_before: 0.67, verdict: "Most of the move came before the news: the market had it already" },
      }),
    });
    const v = beforeTheNews(item);
    expect(v?.headline).toMatch(/^Most of the move/);
    expect(v?.detail).toMatch(/About 67%/);
    expect(v?.detail).toMatch(/never part of the grade/);
    expect(beforeTheNews(makeClaim())).toBeNull();
  });
});
