import { describe, expect, it } from "vitest";
import { liveClaim, makeClaim, makeReport } from "../test-utils";
import { citeInput, claimProgress, progressText, reportMarkdown, reportSections, summaryText } from "./report";

const AT = { repo: "McMuf/Spillover", commit: "b".repeat(40), name: "2027-04-11" };
const item = liveClaim([1, 1, 0]);
const done = makeReport({ counted: 8, hits: 6, status: "Inconclusive", result: "called_it", q_value: 0.2 });
const words = (r = makeReport(), i = item) => reportMarkdown("T", "A.", reportSections(r, i, AT), "CITED", (p) => `https://x.test/${p}`);

describe("a report", () => {
  it("has the nine sections, always in the same order", () => {
    expect(reportSections(makeReport(), item, AT).map((s) => s.title)).toEqual([
      "The claim",
      "The outcome so far",
      "When it was locked",
      "How it is tested",
      "Where the data comes from",
      "Every event",
      "Full statistics",
      "What this cannot tell you",
      "How to reproduce it",
    ]);
    expect(reportSections(done, item, AT)[1]!.title).toBe("The outcome");
  });

  it("gives no result before the last event is in, and never a count without ordinary days", () => {
    const early = words();
    expect(early).toContain("**In progress: 3 of 8 events.**");
    expect(early).toContain("There is no result yet.");
    expect(early).toContain("2 of 3 went as claimed. Ordinary days would give 1 or 2.");
    const end = words(done);
    expect(end).toContain("6 of 8 went as claimed. Ordinary days would give about 4.");
    expect(end).toContain("Simple score: Called it. Luck alone gives 6 or more about 1 time in 7");
    expect(end).toContain("The score is not proof.");
  });

  it("says when ordinary days are not known, as for claims about direction", () => {
    const direction = { ...item, claim: { ...item.claim, measure: "abnormal_return" as const } };
    expect(words(makeReport(), direction)).toContain("we do not know how often ordinary days do the same");
  });

  it("lists every event with its date, its result and whether it counted", () => {
    const md = words();
    expect(md).toContain("| Date | Result | As claimed | Counted |");
    expect(md.match(/\| \d+ \w+ 2027 \|/g)).toHaveLength(4);
    expect(md).toContain("No: other scheduled news in the same days");
    expect(words(makeReport({ events: [], counted: 0, hits: 0, mean: null, ci_lo: null, ci_hi: null, p_value: null }))).toContain("None yet.");
  });

  it("uses its own saved numbers, not the claim's newer ones", () => {
    const later = liveClaim([1, 1, 0, 0, 0, 0]);
    expect(words(makeReport(), later)).toBe(words(makeReport(), item));
  });

  it("gives no p-value before there are enough events for a range", () => {
    expect(words(makeReport({ counted: 1, hits: 1, ci_lo: null, ci_hi: null, p_value: 1 }))).toContain("| p-value | n/a |");
  });

  it("points to the exact commit and file, and gives the file's fingerprint", () => {
    const md = words();
    expect(md).toContain(`git checkout ${"b".repeat(40)}`);
    expect(md).toContain("/blob/main/reports/clm_fed_v1/2027-04-11.json");
    expect(md).toContain("c".repeat(64));
  });

  it("says what it cannot tell, in plain and careful words", () => {
    for (const md of [words(), words(done), summaryText(makeReport(), item), summaryText(done, item)]) {
      const line = "This shows what happened around the news, not that the news caused it.";
      expect(md).toContain(line);
      expect(md.replaceAll(line, "")).not.toMatch(/\b(because|caused?|drove|proves|buy|sell|signal|undefined|null|NaN)\b/i);
    }
  });

  it("says plainly when there is no price source", () => {
    const md = words(makeReport({ sources: makeReport().sources.slice(0, 1), counted: 0, hits: 0, events: [], history: null }));
    expect(md).toContain("There is no price source for");
    expect(md).not.toContain("FRED_API_KEY");
  });
});

describe("how far a test has got", () => {
  it("is said the same way for a report and for its claim", () => {
    expect(progressText(makeReport())).toBe("in progress, 3 of 8 events");
    expect(claimProgress(item)).toBe("in progress, 3 of 8 events");
    expect(progressText(done)).toBe("finished, not proven yet after 8 events");
    expect(progressText(makeReport({ superseded_by: "clm_fed_v2" }))).toBe("stopped at 3 of 8 events, replaced by a newer version");
    expect(claimProgress(makeClaim())).toBe("draft, not registered yet");
  });
});

describe("where a citation leads", () => {
  it("is the saved report, or the live page until there is one", () => {
    const ref = { name: "2027-04-11", date: "2027-04-11", status: "Proposed" as const, counted: 3, needed: 8 };
    const saved = citeInput(item, AT.repo, ref, makeReport());
    expect(saved.url).toMatch(/\/claims\/clm_fed_v1\/report\/2027-04-11$/);
    expect(saved.source).toContain("b".repeat(40));
    const live = citeInput(item, AT.repo, null, null, new Date("2027-05-01T10:00:00Z"));
    expect(live).toMatchObject({ date: null, read: "2027-05-01", progress: "in progress, 3 of 8 events" });
    expect(live.url).toMatch(/\/claims\/clm_fed_v1$/);
  });
});
