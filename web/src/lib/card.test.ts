import { describe, expect, it } from "vitest";
import type { SiteClaim, SiteData } from "../generated/site";
import { makeBacktest, makeClaim, makeSite } from "../test-utils";
import { claimParts, layersOf, liveSlots, lockedOn, nextDate, pastBars, stageOf, type Slot } from "./card";

const fed = (over: Partial<SiteClaim> = {}, claim: Partial<SiteClaim["claim"]> = {}): SiteClaim => {
  const base = makeClaim("clm_fed_v1", over);
  return {
    ...base,
    claim: { ...base.claim, event_type: "FOMC_DECISION", trigger_entities: ["FED"], measure: "abs_excess_return", baseline: "constant_mean", expected_sign: "positive", instrument: { venue: "us_index", symbol: "SPX", basket: null }, ...claim },
  };
};
type Log = SiteClaim["forward_log"][number];
const graded = (date: string, hit: boolean, counted = true): Log => ({ counted, event_id: `ev_${date}`, event_date: date, status: "graded", hit, value: hit ? 0.2 : -0.2, proof: "none" }) as Log;
const scored = (item: SiteClaim, effective_events: number, hits: number): SiteData => {
  const site = makeSite([item]);
  site.scoreboard.claims = [{ claim_id: item.claim.id, effective_events, hits } as SiteData["scoreboard"]["claims"][number]];
  return site;
};

describe("the claim as a sentence", () => {
  it("has four parts, and leaves out who when the event already says it", () => {
    expect(claimParts(fed())).toEqual({ when: "the Fed announces rates", the: "the ", market: "S&P 500", should: "move more than usual", within: "2 trading days" });
  });
  it("names the company, the direction and what is subtracted", () => {
    const p = claimParts(makeClaim("clm_x_v1", { claim: { ...makeClaim().claim, event_type: "EARNINGS_MISS", trigger_entities: ["NVDA"], window: { start: "first_report", end: "+5_trading_days" } } }));
    expect(p.when).toContain("(Nvidia)");
    expect(p.should).toBe("fall more than the wider market explains");
    expect(p.within).toBe("6 trading days");
  });
});

describe("history marks", () => {
  const events = [0.2, -0.1, 0.3, 0.1].map((value, i) => ({ event_id: `e${i}`, event_date: `2025-0${4 - i}-01`, car: value, value }));
  it("puts events in date order and says what ordinary days give", () => {
    const m = pastBars(fed({ backtest: makeBacktest({ events }) }));
    expect(m.bars.map((b) => b.over)).toEqual([true, true, false, true]);
    expect(m.bars[0]!.level).toBeCloseTo(0.6);
    expect(m.centered).toBe(false);
    expect(m.count).toBe("3 of 4 were bigger than on a normal day. By chance, about half would be.");
  });
  it("gives no count for up or down claims, where we do not know what ordinary days give", () => {
    expect(pastBars(makeClaim("clm_x_v1", { backtest: makeBacktest({ events }) })).count).toBeNull();
  });
});

describe("the live test", () => {
  it("has one empty slot per event needed before anything is graded", () => {
    const l = liveSlots(fed());
    expect(l.slots).toEqual(Array(8).fill("empty"));
    expect(l.said).toBe("None of 8 results in yet.");
  });
  it("fills in date order, each showing which way it went", () => {
    const l = liveSlots(fed({ forward_log: [graded("2026-03-01", false), graded("2026-01-01", true)] }));
    expect(l.slots.slice(0, 3)).toEqual(["hit", "miss", "empty"]);
    expect(l.said).toBe("2 of 8 results in, 1 went as claimed; ordinary days go that way about half the time.");
  });
  it("leaves out a result the engine set aside", () => {
    const l = liveSlots(fed({ forward_log: [graded("2026-01-01", true), graded("2026-01-03", false, false), graded("2026-03-01", true)] }));
    expect(l.slots.slice(0, 3)).toEqual(["hit", "hit", "empty"]);
  });
});

describe("the basin's layers", () => {
  const n = (hits: number, misses: number, empty: number) => [...Array(hits).fill("hit"), ...Array(misses).fill("miss"), ...Array(empty).fill("empty")] as Slot[];
  it("are one per event up to twelve", () => {
    expect(layersOf(n(2, 1, 9))).toEqual({ layers: n(2, 1, 9), perLayer: 1 });
  });
  it("hold several events past that, solid only when more than half went as claimed, and only once all are in", () => {
    const { layers, perLayer } = layersOf(n(3, 6, 15));
    expect(perLayer).toBe(2);
    expect(layers).toHaveLength(12);
    // hit hit, hit miss (a tie is not more than half), miss miss, miss miss, then one of two in.
    expect(layers.slice(0, 5)).toEqual(["hit", "miss", "miss", "miss", "empty"]);
  });
});

describe("stage and dates", () => {
  it("follows the engine's status and counts", () => {
    expect(stageOf(fed(), makeSite())).toBe("waiting");
    expect(stageOf(fed({ backtest: null }), makeSite())).toBe("no-history");
    const one = fed({ forward_log: [graded("2026-01-01", true)] });
    expect(stageOf(one, scored(one, 1, 1))).toBe("collecting");
    for (const status of ["Supported", "Not supported", "Inconclusive"] as const) expect(stageOf(fed({ status }), makeSite())).toBe("finished");
  });
  it("shows when it was locked, and the next scheduled event", () => {
    expect(lockedOn(fed({}, { registered_at: "2026-11-21T03:04:05Z" }))).toBe("21 Nov 2026");
    expect(lockedOn(fed())).toBeNull();
    const site = makeSite([fed()]);
    site.upcoming = [{ date: "2027-01-27", event_type: "FOMC_DECISION", claim_ids: ["clm_fed_v1"] } as SiteData["upcoming"][number]];
    expect(nextDate(fed(), site)).toBe("2027-01-27");
  });
});
