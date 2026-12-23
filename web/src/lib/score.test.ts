import { describe, expect, it } from "vitest";
import type { ClearChanceOut, SimpleScoreOut } from "../generated/site";
import { makeLookup } from "../test-utils";
import { chanceText, cutOffText, draftChance, luckText, whyBoth, type DraftClaim } from "./score";

const score = (over: Partial<SimpleScoreOut> = {}): SimpleScoreOut => ({ needed: 8, counted: 8, hits: 6, called_it: 6, busted: 2, luck: 37 / 256, result: "called_it", ...over });
const chance = (over: Partial<ClearChanceOut> = {}): ClearChanceOut => ({ n_history: 60, events: 8, chance: 0.083, points_as_claimed: true, events_for_good: 130, per_year: 8, ...over });

describe("simple score", () => {
  it("always says what luck gives", () => {
    expect(luckText(score())).toBe("Luck alone gives 6 or more about 1 time in 7, and 2 or fewer just as often.");
    expect(cutOffText(score())).toContain('6 or more as claimed is "Called it" and 2 or fewer is "Busted"');
  });
  it("explains why a score and the strict test can differ, and never calls a score proof", () => {
    expect(whyBoth(score(), "Inconclusive")).toMatch(/^Both are true/);
    expect(whyBoth(score({ hits: 4, result: "too_close" }), "Inconclusive")).toBe("The strict test cannot tell either.");
    for (const status of ["Supported", "Not supported", "Inconclusive"] as const) expect(whyBoth(score(), status)).not.toMatch(/prove[sn]?\b|proof/i);
  });
});

describe("chance of a clear answer", () => {
  it("reads as a plain sentence, the same as the engine's", () => {
    expect(chanceText(chance())).toBe(
      "Even if the past pattern is real, 8 events would show it only about 1 time in 12. About 130 events would show it 8 times in 10, about 16 years at the past pace.",
    );
    expect(chanceText(chance({ chance: 0.9 }))).toBe("Even if the past pattern is real, 8 events would show it about 9 times in 10.");
    expect(chanceText(chance({ points_as_claimed: false }))).toContain("points the other way");
  });

  const draft: DraftClaim = { eventType: "FOMC_DECISION", symbol: "SPX", swing: true, windowEnd: "+1_trading_day", baseline: "constant_mean", events: 9 };
  const chances = [{ events: 8, chance: 0.1 }, { events: 10, chance: 0.2 }, { events: 50, chance: 0.85 }];
  it("covers a claim being written only when it asks a lookup page's question", () => {
    const l = [makeLookup({ chances })];
    expect(draftChance(draft, l)).toMatchObject({ low: true });
    expect(draftChance(draft, l)!.text).toContain("8 events would show it only about 1 time in 10. About 50 events");
    expect(draftChance({ ...draft, events: 60 }, l)).toEqual({ text: "Even if the past pattern is real, 50 events would show it about 9 times in 10.", low: false });
    expect(draftChance({ ...draft, swing: false }, l)).toBeNull();
    expect(draftChance({ ...draft, windowEnd: "+4_trading_day" }, l)).toBeNull();
    expect(draftChance({ ...draft, symbol: "BTC" }, l)).toBeNull();
    expect(draftChance(draft, [makeLookup({ chances, mean: -0.1 })])!.text).toContain("no bigger than usual");
    expect(draftChance(draft, [makeLookup()])).toBeNull();
  });
});
