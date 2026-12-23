import { describe, expect, it } from "vitest";
import { makeLookup } from "../test-utils";
import { answer, compareAnswer, compared, eventSentence, question, upAndDown, verdict } from "./lookup";

const l = makeLookup();

describe("lookup wording", () => {
  it("asks and answers in plain sentences, with what ordinary days would give", () => {
    expect(question(l)).toBe("What usually happens to the S&P 500 after Fed decisions?");
    expect(answer(l)).toBe("The S&P 500 moved more than on a normal day after 3 of 4 Fed decisions since January 2025. Ordinary days would give about 2.");
  });

  it("is neutral unless the engine's whole range is on one side", () => {
    expect(verdict(l, 12)).toMatchObject({ label: "Too close to call", clear: false });
    expect(verdict(makeLookup({ verdict: "bigger" }), 12)).toMatchObject({ label: "Bigger moves than usual", clear: true });
    expect(verdict(makeLookup({ verdict: "smaller" }), 12).clear).toBe(true);
    expect(verdict(makeLookup({ verdict: "too_few" }), 12).label).toBe("Too few to say");
  });

  it("says so when a result is clear alone but not among everything that was checked", () => {
    const v = verdict(makeLookup({ mean: 0.06, ci_lo: 0.01, ci_hi: 0.12 }), 12);
    expect(v).toMatchObject({ label: "Too close to call", clear: false });
    expect(v.detail).toBe("It looks bigger on its own, but we checked 12 pairings like this one, so it could be chance.");
  });

  it("puts the up count next to how often the market rises anyway", () => {
    expect(upAndDown(l)).toEqual({ after: "Up 2 times, down 2 times (up 50% of the time).", ordinary: "Over ordinary two-day stretches it rises 58% of the time." });
  });

  it("says what one report was followed by, and why one is not counted", () => {
    expect(eventSentence(l, l.events[0]!)).toBe(
      "January 29, 2025: the S&P 500 rose 1.2% over that day and the next. That is more than on a normal day: a bigger move than 80% of ordinary stretches before it.",
    );
    expect(eventSentence(l, l.events[2]!)).toContain("not more than on a normal day");
    expect(eventSentence(l, l.events[3]!)).toContain("Not counted, because the same days had an inflation report.");
  });

  it("compares pairings by size and names only the clear ones", () => {
    const rows = compared([
      makeLookup({ mean: 0.05 }),
      makeLookup({ market: "dollar", mean: 0.17, ci_lo: 0.08, ci_hi: 0.26, verdict: "bigger" }),
      makeLookup({ report: "cpi", market: "yen", verdict: "too_few" }),
    ]);
    expect(rows.map((r) => r.market)).toEqual(["dollar", "sp500"]);
    expect(compareAnswer(rows)).toBe(
      "We checked 2 pairings of a report and a market. Bigger moves than on a normal day are clear for 1: the US dollar after Fed decisions. The rest are too close to call.",
    );
    expect(compareAnswer([rows[1]!])).toContain("None is clearly followed");
  });

  it("handles a market with nothing to count yet", () => {
    expect(answer(makeLookup({ events: [], n_counted: 0 }))).toMatch(/not enough history/);
  });

  it("never says the news caused a move, and never sounds like advice", () => {
    const words = ["bigger", "smaller", "too_close", "too_few"].flatMap((v) => {
      const x = makeLookup({ verdict: v as "bigger" });
      return [question(x), answer(x), verdict(x, 12).label, verdict(x, 12).detail, upAndDown(x).after, ...x.events.map((e) => eventSentence(x, e).replace("Not counted, because", ""))];
    });
    for (const w of words) expect(w).not.toMatch(/\b(because|caused?|drove|makes?|buy|sell|signal|profit)\b/i);
  });
});
