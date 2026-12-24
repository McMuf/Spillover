import { describe, expect, it } from "vitest";
import { makePreview, makeSite } from "../test-utils";
import { EMPTY_FORM } from "./claimForm";
import { suggestedFalsifier } from "./claimGuide";
import { canCompare, DAYS, hear, LABELS, MARKETS, NEWS, settle, SIDES, type Draft } from "./hunch";
import { answerTo, canSettle, askInstead, findPreview, fromForm, sentence, snagWords, toForm } from "./hunchWords";

const FED: Draft = { news: "fed", market: "sp500", side: "bigger", days: 1, versus: false };
const every: Draft[] = NEWS.flatMap((news) => MARKETS.flatMap((market) => SIDES.flatMap((side) => DAYS.flatMap((days) => (canCompare(market) ? [false, true] : [false]).map((versus) => ({ news, market, side, days, versus }))))));

describe("the answer", () => {
  it("always gives what ordinary days would do beside the count", () => {
    expect(answerTo(FED, makePreview()).words).toBe("The S&P 500 moved more than on a normal day after 26 of 40 Fed decisions since July 2021. Ordinary days would give about 20.");
    const rose = makePreview({ measure: "abnormal_return", n_over: 25, n_under: 14, typical: 0.55 });
    expect(answerTo({ ...FED, side: "up", days: 4 }, rose).words).toBe("The S&P 500 rose in the week after 25 of 40 Fed decisions since July 2021 (63%). Over ordinary one-week stretches it rises 55% of the time.");
    // One flat day is neither up nor down.
    expect(answerTo({ ...FED, side: "down" }, rose).count).toEqual([14, 40]);
  });
  it("is grey unless the engine calls it clear, and takes no side for a hunch that goes the other way", () => {
    expect(answerTo(FED, makePreview())).toMatchObject({ label: "Too close to call", clear: false });
    expect(answerTo(FED, makePreview({ ci_lo: 0.01 })).detail).toContain("40 questions like this one, so it could be chance");
    const above = makePreview({ verdict: "above" });
    expect(answerTo(FED, above)).toMatchObject({ label: "Bigger moves than usual", clear: true, fit: "The past fits your hunch." });
    expect(answerTo({ ...FED, side: "same" }, above).fit).toContain("against");
    expect(answerTo({ ...FED, side: "same" }, makePreview()).fit).toContain("not proof");
  });
  it("explains a stretch where other news always falls, instead of showing a count", () => {
    const none = makePreview({ n_counted: 0, verdict: "too_few" });
    expect(answerTo({ ...FED, days: 20 }, none)).toMatchObject({ count: null, label: "Cannot tell" });
    expect(answerTo({ ...FED, days: 20 }, none).words).toContain("cannot be told apart");
    expect([canSettle(none), canSettle(undefined), canSettle(makePreview())]).toEqual([false, false, true]);
  });
  it("never says the news caused anything, and never sounds like a tip", () => {
    const previews = (["above", "below", "too_close", "too_few"] as const).map((verdict) => makePreview({ verdict }));
    const said = every.flatMap((d) => [sentence(d), ...previews.flatMap((p) => Object.values(answerTo(d, p)).filter((x) => typeof x === "string"))]);
    for (const news of LABELS.news) for (const market of LABELS.market) said.push(...Object.values(snagWords(settle({ news, market, side: "none", wait: "none", once: true, outcome: false, versus: false }))));
    for (const s of said) expect(s).not.toMatch(/\b(because|caused?|drove|proves?|buy|sell|undefined|NaN)\b/i);
  });
});

describe("when their own news cannot be tested", () => {
  it("asks about the market they named, and never leaves a gap in the words", () => {
    const trend = settle({ news: "trend", market: "cyber", side: "down", wait: "none", once: false, outcome: false, versus: false });
    expect(snagWords(trend).title).toBe("That is a slow change, not one day's news");
    expect(askInstead("news", trend)).toBe("How the cybersecurity sector moved after");
    for (const market of LABELS.market) expect(askInstead("news", settle({ ...trend.heard, market }))).not.toContain("undefined");
  });
});

describe("one idea, two views", () => {
  it("survives the trip through the form, whatever was chosen", () => {
    for (const d of every) {
      const { form, direction } = toForm(d, EMPTY_FORM, "down");
      expect(fromForm(form, direction, d.side === "same")).toEqual(d);
    }
  });
  it("keeps words the person wrote, and rewrites its own as choices change", () => {
    const one = toForm(FED, EMPTY_FORM, "down");
    expect(one.form.statement).toBe("When the Fed announces a decision, the S&P 500 moves more than usual by the next trading day.");
    const two = toForm({ ...FED, market: "yen" }, one.form, one.direction);
    expect(two.form.statement).toContain("the dollar against the yen moves");
    expect(two.form.falsifier).toBe(suggestedFalsifier("USDJPY", "swing", 8));
    const mine = toForm({ ...FED, side: "up" }, { ...two.form, statement: "My own words.", falsifier: "My own test of it." }, two.direction);
    expect(mine.form).toMatchObject({ statement: "My own words.", falsifier: "My own test of it.", symbol: "SPX" });
  });
  it("has no words for baskets, outlets or a stock, so the full form keeps those", () => {
    const { form } = toForm(FED, EMPTY_FORM, "down");
    for (const over of [{ basket: "A, B" }, { factors: "MKT" }, { reportedBy: ["wsj.com"] }, { symbol: "NVDA" }, { eventType: "CYBER_INCIDENT" }, { windowEnd: "+3_trading_days" }]) expect(fromForm({ ...form, ...over }, "up", false)).toBeNull();
    expect(fromForm(form, "calm", false)).toBeNull();
  });
  it("finds the engine's answer for a hunch typed in plain words", () => {
    const r = settle(hear("stocks swing more on fed days"));
    expect(findPreview(makeSite(), r.draft!)).toMatchObject({ event_type: "FOMC_DECISION", symbol: "SPX" });
    expect(findPreview(makeSite(), { ...r.draft!, side: "up" })).toBeUndefined();
  });
});
