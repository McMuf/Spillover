import { describe, expect, it } from "vitest";
import type { SiteClaim } from "../generated/site";
import { liveClaim, makeBacktest, makeClaim, makePick, makeSite } from "../test-utils";
import { canPick, commonSide, commonText, ENOUGH, resultsFor, scoreOf, scoreText, totalOf } from "./picks";

// Results on 10 January, February, March... 2027.
const item = liveClaim([1, 0, 1]);
const dates = (over: Parameters<typeof makePick>[0]) => resultsFor(item, makePick(over)).map((r) => r.event_date.slice(5, 7));

describe("which results a pick earns", () => {
  it("counts only events on a later day than the pick, in New York", () => {
    expect(dates({ picked_at: "2027-01-09T23:00:00Z" })).toEqual(["01", "02", "03"]);
    expect(dates({ picked_at: "2027-01-10T14:00:00Z" })).toEqual(["02", "03"]);
    // 3 am in London on the 10th is still the 9th in New York.
    expect(dates({ picked_at: "2027-01-10T03:00:00Z" })).toEqual(["01", "02", "03"]);
  });
  it("gives an event on the day of a switch to the old pick, and never to both", () => {
    const at = "2027-02-10T20:00:00Z";
    expect(dates({ ended_at: at })).toEqual(["01", "02"]);
    expect(dates({ side: "no", picked_at: at })).toEqual(["03"]);
  });
  it("leaves out results that do not count for the claim", () => {
    const aside: SiteClaim = { ...item, forward_log: item.forward_log.map((r, i) => (i === 1 ? { ...r, counted: false } : r)) };
    expect(resultsFor(aside, makePick())).toHaveLength(2);
  });
  it("scores each side from its own point of view", () => {
    expect(scoreOf(item, makePick())).toEqual({ n: 3, hits: 2 });
    expect(scoreOf(item, makePick({ side: "no" }))).toEqual({ n: 3, hits: 1 });
  });
});

describe("the words around a score", () => {
  it("never give a score without what ordinary days would give", () => {
    expect(scoreText({ n: 1, hits: 1 })).toMatch(/ordinary day/);
    expect(scoreText({ n: 4, hits: 3 })).toBe("3 of 4. The same number of ordinary days would score about 2.");
    expect(scoreText({ n: 0, hits: 0 })).toBe("No results since your pick yet.");
  });
  it("hold back the comparison until there are enough results", () => {
    expect(commonText({ n: 3, hits: 2, common: null })).toMatch(/After 20 results.*You have 3/);
    expect(commonText({ n: 20, hits: 9, common: 12 })).toBe("Always picking the more common past result would have scored 12 of 20.");
  });
});

describe("a person's total", () => {
  const past = (values: number[]) => makeBacktest({ events: values.map((value, i) => ({ event_id: `p${i}`, event_date: `2025-01-0${i + 1}`, car: 0, value })) });
  it("picks the more common side from events before the claim was locked", () => {
    const locked = { ...item.claim, registered_at: "2025-01-04T00:00:00Z" };
    expect(commonSide({ ...item, claim: locked, backtest: past([0.1, 0.2, -0.1]) })).toBe("yes");
    expect(commonSide({ ...item, claim: locked, backtest: past([0.1, -0.2, -0.1, 0.3, 0.3]) })).toBe("no");
  });
  it("adds up every pick, and sets it against the common side on the same events", () => {
    const claims = ["a", "b", "c", "d"].map((n) => ({ ...liveClaim([1, 1, 1, 0, 1, 1]), claim: { ...item.claim, id: `clm_${n}_v1` }, backtest: past([0.1, 0.1]) }));
    const site = makeSite(claims);
    const picks = claims.map((c, i) => makePick({ id: i, claim_id: c.claim.id, side: i ? "yes" : "no" }));
    const total = totalOf(picks, site);
    expect(total).toEqual({ n: 24, hits: 1 + 15, common: 20 });
    expect(total.n).toBeGreaterThanOrEqual(ENOUGH);
    expect(totalOf(picks.slice(0, 2), site).common).toBeNull();
  });
  it("skips a pick on a claim that no longer exists", () => {
    expect(totalOf([makePick({ claim_id: "clm_gone_v1" })], makeSite([item]))).toEqual({ n: 0, hits: 0, common: null });
  });
});

describe("what can be picked", () => {
  it("is a live claim with a score and results to come", () => {
    expect(canPick(item)).toBe(true);
    expect(canPick(liveClaim([1, 1, 1, 1, 1, 1, 1, 1]))).toBe(false);
    expect(canPick({ ...item, superseded_by: "clm_fed_v2" })).toBe(false);
    expect(canPick(makeClaim("clm_x_v1", { status: "Proposed" }))).toBe(false);
  });
});
