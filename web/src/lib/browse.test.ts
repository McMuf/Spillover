import { describe, expect, it } from "vitest";
import type { SiteClaim, SiteData } from "../generated/site";
import { makeClaim, makeSite } from "../test-utils";
import { browse, TOPIC_LINE } from "./browse";
import { categoryOf } from "./plain";

const claim = (id: string, c: Partial<SiteClaim["claim"]>, over: Partial<SiteClaim> = {}): SiteClaim => {
  const base = makeClaim(id, over);
  return { ...base, claim: { ...base.claim, ...c } };
};
const index = (symbol: string) => ({ venue: "us_index" as const, symbol, basket: null });
const A = claim("clm_fed_spx_v1", { event_type: "FOMC_DECISION", measure: "abs_excess_return", instrument: index("SPX") });
const B = claim("clm_jobs_ndq_v1", { event_type: "JOBS_REPORT", instrument: index("NASDAQ"), expected_sign: "negative" });
const C = claim("clm_deal_v1", { event_type: "ACQUISITION_ANNOUNCED", expected_sign: "positive" }, { backtest: null });
const PLACEBO = claim("clm_placebo_v1", { event_type: "RANDOM_DATE", instrument: index("SPX") });
const OLD = claim("clm_old_v1", {}, { superseded_by: "clm_fed_spx_v1" });
const site = makeSite([B, A, C, PLACEBO, OLD]);
site.upcoming = [{ date: "2027-01-08", claim_ids: ["clm_jobs_ndq_v1"] }, { date: "2027-01-27", claim_ids: ["clm_fed_spx_v1"] }] as SiteData["upcoming"];
const ids = (q: string) => browse(site, new URLSearchParams(q)).groups.map((g) => [g.topic, g.claims.map((c) => c.claim.id)]);

describe("browse", () => {
  it("groups by topic, soonest event first, without control tests or replaced versions", () => {
    expect(ids("")).toEqual([
      ["Fed & Macro", ["clm_jobs_ndq_v1", "clm_fed_spx_v1"]],
      ["Deals", ["clm_deal_v1"]],
    ]);
  });
  it("shows control tests last, only when asked for", () => {
    expect(ids("control=1").at(-1)).toEqual(["Control test", ["clm_placebo_v1"]]);
    expect(ids("topic=Control+test")).toEqual([["Control test", ["clm_placebo_v1"]]]);
    expect(browse(site, new URLSearchParams()).controls).toBe(1);
  });
  it("filters by topic, market, direction and stage, together", () => {
    expect(ids("topic=Deals")).toEqual([["Deals", ["clm_deal_v1"]]]);
    expect(ids("market=SPX")).toEqual([["Fed & Macro", ["clm_fed_spx_v1"]]]);
    expect(ids("direction=down")).toEqual([["Fed & Macro", ["clm_jobs_ndq_v1"]]]);
    expect(ids("stage=no-history")).toEqual([["Deals", ["clm_deal_v1"]]]);
    expect(ids("market=SPX&direction=down")).toEqual([]);
  });
  it("searches in the words on the card, and offers only choices that lead somewhere", () => {
    expect(ids("q=jobs+report")).toEqual([["Fed & Macro", ["clm_jobs_ndq_v1"]]]);
    const { filters } = browse(site, new URLSearchParams());
    expect(filters.map((f) => f.key)).toEqual(["topic", "market", "direction", "stage"]);
    expect(filters[0]!.options.map((o) => o.value)).toEqual(["Fed & Macro", "Deals"]);
    expect(filters[3]!.options.map((o) => o.label)).toEqual(["No history yet", "Waiting for events"]);
  });
  it("has a line for every topic an event can have", () => {
    for (const t of ["EARNINGS_BEAT", "CAPEX_RAISE", "TOKEN_UNLOCK", "ACQUISITION_ANNOUNCED", "REGULATORY_ACTION", "EXEC_DEPARTURE", "CPI_RELEASE", "LARGE_MOVE_UP", "BANKRUPTCY", "RANDOM_DATE", "NEW"]) expect(TOPIC_LINE[categoryOf(t)]).toBeTruthy();
  });
});
