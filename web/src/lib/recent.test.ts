import { beforeEach, describe, expect, it } from "vitest";
import { makeLookup, makeSite } from "../test-utils";
import { forgetRecent, recentLookups, remember } from "./recent";

const markets = ["sp500", "nasdaq", "dollar", "yen", "other"];
const site = { ...makeSite(), lookups: markets.map((market) => makeLookup({ market })) };

describe("recently viewed", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps the last four, newest first, each once", () => {
    for (const market of [...markets, "nasdaq"]) remember({ report: "fed", market });
    expect(recentLookups(site).map((l) => l.market)).toEqual(["nasdaq", "other", "yen", "dollar"]);
    forgetRecent();
    expect(recentLookups(site)).toEqual([]);
  });

  it("ignores pages that no longer exist and storage it cannot read", () => {
    remember({ report: "fed", market: "gone" });
    expect(recentLookups(site)).toEqual([]);
    window.localStorage.setItem("spillover-recent", "{not json");
    expect(recentLookups(site)).toEqual([]);
  });
});
