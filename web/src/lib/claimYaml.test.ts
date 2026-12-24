import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMPTY_FORM, fromYaml, problemsIn, pullRequestUrl, toYaml, type ClaimForm } from "./claimYaml";

const GOOD: ClaimForm = {
  ...EMPTY_FORM,
  id: "clm_demo_v1",
  statement: "After a headline, the stock falls by more than the market explains.",
  eventType: "DEMO_EVENT",
  entities: "ABC, DEF",
  venue: "us_equity",
  symbol: "ABC",
  windowEnd: "+1_trading_day",
  expectedSign: "negative",
  baseline: "factor_only",
  measure: "abnormal_return",
  respondsTo: null,
  relation: null,
  reportedBy: [],
  minEvents: 8,
  falsifier: "The interval includes zero after eight forward events.",
  handle: "someone",
};

describe("claim YAML generator and validator", () => {
  const problems = (over: Partial<ClaimForm> = {}) => problemsIn({ ...GOOD, ...over });

  it("writes a swing claim and a counter-claim the engine's schema accepts", () => {
    const f: ClaimForm = { ...GOOD, measure: "abs_excess_return", respondsTo: { claim: "clm_other_v2", stance: "counter" } };
    expect(toYaml(f)).toContain("measure: abs_excess_return");
    expect(toYaml(f)).toContain("responds_to: {claim: clm_other_v2, stance: counter}");
    expect(problemsIn(f)).toEqual([]);
  });

  it("produces a claim that passes the engine's own JSON Schema", () => {
    expect(problems()).toEqual([]);
  });

  it("never calls the empty form fine, and says what is missing in plain sentences", () => {
    const found = problemsIn({ ...EMPTY_FORM });
    expect(found.map((p) => p.field).sort()).toEqual(["entities", "eventType", "falsifier", "handle", "id", "statement", "symbol"]);
    for (const { text } of found) {
      expect(text).toMatch(/^[A-Z].*\.$/);
      expect(text).not.toMatch(/must|_ME|instrument\.|schema|pattern/);
    }
  });

  it.each([
    [{ id: "Clm_Bad" }, "id"],
    [{ id: "clm_no_version" }, "id"],
    [{ minEvents: 3 }, "minEvents"],
    [{ venue: "" }, "venue"],
    [{ falsifier: "short" }, "falsifier"],
    [{ entities: "" }, "entities"],
    [{ windowEnd: "tomorrow" }, "windowEnd"],
    [{ basket: "DAL" }, "basket"],
    [{ factors: "A, B, C, D" }, "factors"],
    [{ confidence: 1.4 }, "confidence"],
    [{ symbol: "A B" }, "symbol"],
    [{ handle: "" }, "handle"],
    [{ venue: "us: {" }, "file"],
    [{ kept: { banana: 1 } }, "file"],
  ] as Array<[Partial<ClaimForm>, string]>)("puts the problem with %j next to its field", (patch, field) => {
    expect(problems(patch).map((p) => p.field)).toEqual([field]);
  });

  it("accepts RFC 3339 timestamps and rejects near-misses (the compiled date-time check)", () => {
    const stamped = (v: string) => problemsIn(GOOD, toYaml(GOOD).replace("set_by_ci_on_merge", v));
    expect(stamped("2026-01-05T12:00:00Z")).toEqual([]);
    expect(stamped('"2026-01-05T12:00:00+02:00"')).toEqual([]);
    for (const bad of ["yesterday", '"2026-13-45T25:61:61Z"', '"2026-01-05"', '"2026-01-05T12:00:00"']) expect(stamped(bad)[0]?.text, bad).toContain("registered_at");
  });

  it("puts quotes around symbols the engine's YAML reader would take for true, false or a number", () => {
    expect(toYaml({ ...GOOD, entities: "ON, NVDA", symbol: "005930" })).toMatch(/\["ON", NVDA\][\s\S]*symbol: "005930"/);
  });

  it("keeps multi-line text readable and registers via CI", () => {
    const yaml = toYaml({ ...GOOD, statement: "line one\nline two is here" });
    expect(yaml).toContain("statement: >\n  line one\n  line two is here");
    expect(yaml).toContain("registered_at: set_by_ci_on_merge");
  });

  it("builds a GitHub new-file URL that carries the file name and content", () => {
    const url = new URL(pullRequestUrl("McMuf/Spillover", "clm_demo_v1", "id: clm_demo_v1\n"));
    expect(url.pathname).toBe("/McMuf/Spillover/new/main/claims");
    expect(url.searchParams.get("filename")).toBe("clm_demo_v1.yaml");
    expect(url.searchParams.get("value")).toBe("id: clm_demo_v1\n");
  });
});

describe("second-order and outlet claims", () => {
  it("writes the link and the outlets in a form the engine's schema accepts", () => {
    const f: ClaimForm = { ...GOOD, entities: "NVDA", symbol: "TSM", relation: "supplier", reportedBy: ["reuters.com", "wsj.com"] };
    const text = toYaml(f);
    expect(text).toContain("relation: supplier");
    expect(text).toContain("reported_by: [reuters.com, wsj.com]");
    expect(problemsIn(f)).toEqual([]);
  });

  it("leaves both out when unused", () => {
    const text = toYaml(GOOD);
    expect(text).not.toContain("relation:");
    expect(text).not.toContain("reported_by:");
  });
});

describe("bringing in a claim file", () => {
  const FULL: ClaimForm = { ...GOOD, basket: "DAL, UAL", factors: "MKT, XLK", confidence: 0.7, versions: 4, relation: "peer", reportedBy: ["reuters.com"], respondsTo: { claim: "clm_other_v2", stance: "refine" }, kept: { decompose: ["spillover"], analyst: { name: "bot", model: "m", version: "1" } } };

  it("loses nothing on the way out and back", () => {
    for (const f of [GOOD, FULL]) {
      const back = fromYaml(toYaml(f));
      expect(back).toEqual({ form: f, direction: "down" });
      expect(problemsIn(f)).toEqual([]);
    }
  });

  it("knows all four directions", () => {
    const way = (o: Partial<ClaimForm>) => (fromYaml(toYaml({ ...GOOD, ...o })) as { direction: string }).direction;
    expect([way({ expectedSign: "positive" }), way({ measure: "abs_excess_return", expectedSign: "positive" }), way({ measure: "abs_excess_return" })]).toEqual(["up", "swing", "calm"]);
  });

  it("explains a file it cannot use, in plain words", () => {
    for (const bad of ["id: [unclosed", "just some words", "- a\n- b", "a: 1", "x".repeat(30_000)]) expect((fromYaml(bad) as { problem: string }).problem, bad.slice(0, 20)).toMatch(/^That/);
  });

  it("opens every registered claim", () => {
    const names = readdirSync("../claims").filter((n) => n.endsWith(".yaml") && !n.startsWith("_"));
    expect(names.length).toBeGreaterThan(5);
    for (const n of names) {
      const got = fromYaml(readFileSync(`../claims/${n}`, "utf8"));
      if ("problem" in got) throw new Error(`${n}: ${got.problem}`);
      expect(problemsIn(got.form), n).toEqual([]);
    }
  });
});
