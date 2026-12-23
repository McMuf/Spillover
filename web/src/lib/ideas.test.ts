import { describe, expect, it } from "vitest";
import { makeClaim, makeSite } from "../test-utils";
import { EMPTY_FORM } from "./claimForm";
import { draftIdea, existingClaim, relatedClaims } from "./ideas";

const fed = { ...EMPTY_FORM, eventType: "FOMC_DECISION", symbol: "SPX", venue: "us_index", baseline: "constant_mean", measure: "abs_excess_return" } as const;
const KEY = "FOMC_DECISION||us_index:SPX|+1|size|own|";

describe("one claim per idea", () => {
  const live = makeClaim("clm_fed_v2", { idea: KEY });
  const site = makeSite([makeClaim("clm_fed_v1", { idea: KEY, superseded_by: "clm_fed_v2" }), live]);

  it("finds the live claim for a draft, whichever way the draft points", () => {
    expect(draftIdea(fed, site.taxonomy)).toBe(KEY);
    expect(existingClaim(fed, site)).toBe(live);
    expect(existingClaim({ ...fed, expectedSign: "positive" }, site)).toBe(live);
    expect(existingClaim({ ...fed, windowEnd: "+4_trading_days" }, site)).toBeNull();
  });
  it("counts the companies in the news only where they vary", () => {
    const hack = { ...EMPTY_FORM, eventType: "CYBER_INCIDENT", symbol: "ABC", entities: "XYZ, ABC" };
    expect(draftIdea(hack, site.taxonomy)).toBe("CYBER_INCIDENT|ABC+XYZ|us_equity:ABC|+1|direction|MKT|");
  });
  it("lists another window on the same event and market as related, not as the same", () => {
    const week = makeClaim("clm_week_v1", { idea: "FOMC_DECISION||us_index:SPX|+4|size|own|" });
    const usd = makeClaim("clm_usd_v1", { idea: "FOMC_DECISION||fx:USD|+1|size|own|" });
    expect(relatedClaims(live, makeSite([live, week, usd]))).toEqual([week]);
  });
});
