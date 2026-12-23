import { describe, expect, it } from "vitest";
import { makeBacktest, makeClaim, makeLookup, makeSite } from "../test-utils";
import type { Headline } from "./liveNews";
import { desk, matchedTo, pastTimes, reportOf } from "./newsDesk";

const H = (title: string, over: Partial<Headline> = {}): Headline => ({ headline_id: title, title, url: "https://x.example/1", domain: "x.example", seen_at: "2026-12-23T10:00:00Z", image: null, event_type: "NONE", entities: [], confidence: "low", ...over }) as Headline;

describe("matching a headline to a report we have history for", () => {
  it.each([
    ["Fed holds interest rates steady as inflation cools", "fed"],
    ["Federal Reserve cuts rates by a quarter point", "fed"],
    ["What to expect from the Fed rate decision on Wednesday", "fed"],
    ["CPI report: prices rose 0.3% in December", "cpi"],
    ["U.S. consumer prices climb more than expected", "cpi"],
    ["Jobs report shows hiring slowed", "jobs"],
    ["Nonfarm payrolls rise by 120,000", "jobs"],
  ])("%s", (title, report) => expect(reportOf(H(title))).toBe(report));

  it.each([
    "Fed's favored inflation measure shows prices climbed 3.8% last month, above central bank's target",
    "November PCE Report: PCE Inflation Index Up 3.8%, Stronger Than Expected",
    "Bank of Canada Officials Opted for Rate Boost Over Hold, Minutes Say",
    "UK consumer prices rise at slowest pace in a year",
    "Shoppers are fed up with cuts to interest rates on savings",
    "10-year Treasury yield rises above 5.03% as inflation remains elevated",
    "Key inflation gauge hits three-year high as prices keep rising too fast",
  ])("leaves out: %s", (title) => expect(reportOf(H(title))).toBeNull());
});

describe("the news desk", () => {
  const site = makeSite([makeClaim("clm_reg_v1", { claim: { ...makeClaim("clm_reg_v1").claim, event_type: "REGULATORY_ACTION" }, backtest: makeBacktest({ n_effective: 12 }) })]);
  const fed = H("Fed holds rates steady", { seen_at: "2026-12-23T08:00:00Z" });
  const testable = H("Regulator charges ABC", { event_type: "EARNINGS_MISS", entities: ["ABC"], seen_at: "2026-12-23T09:00:00Z" });
  const unpriced = H("ZZZ to buy a rival", { event_type: "ACQUISITION_ANNOUNCED", entities: ["ZZZ"], seen_at: "2026-12-23T07:00:00Z" });
  const plain = H("Christmas hamper scheme marks 15th anniversary");

  it("leads with headlines we have history for, then testable ones; the rest are other headlines", () => {
    const d = desk(site, [plain, unpriced, testable, fed]);
    expect(d.lead).toEqual([fed, testable]);
    expect(d.other).toEqual([unpriced, plain]);
  });
  it("gives the score with the number of times, and says what ordinary days would give", () => {
    const past = pastTimes(site, fed)!;
    expect(past.n).toBe(makeLookup().n_counted);
    expect(past.rows[0]).toMatchObject({ name: "S&P 500", to: "/after/fed/sp500", score: "3 of 4" });
    expect(past.note).toContain("Ordinary days would give about half");
  });
  it("uses claims on that kind of event when there is no report page, and nothing when there is neither", () => {
    expect(pastTimes(site, H("x", { event_type: "REGULATORY_ACTION" }))).toMatchObject({ n: 12, rows: [{ to: "/claims/clm_reg_v1", score: null }] });
    expect(pastTimes(site, testable)).toBeNull();
    expect(pastTimes(site, plain)).toBeNull();
    expect(matchedTo(plain)).toBeNull();
    expect(matchedTo(fed)).toBe("Fed decisions");
  });
});
