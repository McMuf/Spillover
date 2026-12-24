import { describe, expect, it } from "vitest";
import { citation, citationHtml, type CiteInput } from "./cite";

const C: CiteInput = {
  id: "clm_fomc_abs_move_spx_v2",
  title: "Testing: the S&P 500 swings more than usual after a Fed decision",
  author: "McMuf",
  progress: "in progress, 3 of 8 events",
  date: "2026-12-24",
  read: "2027-02-01",
  url: "https://mcmuf.github.io/Spillover/claims/clm_fomc_abs_move_spx_v2/report/2026-12-24",
  source: "https://github.com/McMuf/Spillover/tree/abc",
};
const TITLE = "Testing: the S&P 500 swings more than usual after a Fed decision";
const LIVE: CiteInput = { ...C, date: null, url: "https://mcmuf.github.io/Spillover/claims/clm_fomc_abs_move_spx_v2" };

describe("citations of a saved report", () => {
  it("writes APA, MLA and Chicago", () => {
    expect(citation("apa", C)).toBe(`McMuf. (2026, December 24). ${TITLE} (Spillover claim ${C.id}; in progress, 3 of 8 events). Spillover. ${C.url}`);
    expect(citation("mla", C)).toBe(`McMuf. “${TITLE}.” Spillover, claim ${C.id}, in progress, 3 of 8 events, 24 Dec. 2026, ${C.url}.`);
    expect(citation("chicago", C)).toBe(`McMuf. “${TITLE}.” Spillover claim ${C.id}. In progress, 3 of 8 events. December 24, 2026. ${C.url}.`);
  });

  it("writes BibTeX that compiles: special characters escaped", () => {
    const b = citation("bibtex", C);
    expect(b.startsWith("@misc{spillover_clm_fomc_abs_move_spx_v2_20261224,")).toBe(true);
    expect(b).toContain("the S\\&P 500 swings");
    expect(b).toContain("howpublished = {Spillover claim clm\\_fomc\\_abs\\_move\\_spx\\_v2}");
    expect(b).toContain("note         = {In progress, 3 of 8 events. Code and data: https://github.com/McMuf/Spillover/tree/abc}");
    expect(b).toContain(`url          = {${C.url}}\n}`);
  });

  it("writes RIS with the tags reference managers read, one per line", () => {
    const lines = citation("ris", C).split("\r\n");
    expect(lines[0]).toBe("TY  - RPRT");
    expect(lines.at(-1)).toBe("ER  - ");
    for (const l of ["AU  - McMuf", `TI  - ${TITLE}`, "PY  - 2026", "DA  - 2026/12/24", `UR  - ${C.url}`]) expect(lines).toContain(l);
    for (const l of lines) expect(l).toMatch(/^[A-Z][A-Z0-9] {2}- /);
  });

  it("keeps italics for documents, with the text made safe", () => {
    expect(citationHtml("apa", C)).toContain("<i>Testing: the S&amp;P 500 swings");
    expect(citationHtml("mla", C)).toContain("<i>Spillover</i>");
    expect(citationHtml("ris", C)).toBeNull();
  });

  it("puts no full stop after a question", () => {
    expect(citation("mla", { ...C, title: "Do random days look unusual?" })).toContain("“Do random days look unusual?” Spillover");
  });
});

describe("every style", () => {
  it("says how far the test has got, whoever cites it", () => {
    for (const s of ["apa", "mla", "chicago", "bibtex", "ris"] as const)
      for (const c of [C, LIVE]) expect(citation(s, c).toLowerCase()).toContain("in progress, 3 of 8 events");
  });

  it("says when a page with no lasting address was read, and claims no date for it", () => {
    expect(citation("apa", LIVE)).toContain("(n.d.)");
    expect(citation("apa", LIVE)).toContain("Retrieved February 1, 2027, from");
    expect(citation("mla", LIVE)).toContain("Accessed 1 Feb. 2027.");
    expect(citation("chicago", LIVE)).toContain("Accessed February 1, 2027.");
    expect(citation("bibtex", LIVE)).toContain("urldate      = {2027-02-01}");
    expect(citation("ris", LIVE)).toContain("Y2  - 2027/02/01");
    expect(citation("ris", LIVE)).not.toContain("DA  - ");
  });
});
