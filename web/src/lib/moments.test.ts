import { describe, expect, it } from "vitest";
import { liveClaim as fed, makeClaim } from "../test-utils";
import { basinShapes, basinText } from "./basin";
import { fit, LOOK, previewSvg, storySvg } from "./cards";
import { contrast } from "../design/tokens";
import { isEventDay, momentOf, ordinaryScore, questionOf, scoreLine, scoreNote, sizeText } from "./moments";

const STAGES = [[], [1], [0], [1, 0, 1, 1], [0, 1], [1, 1, 1, 0, 1, 1, 1, 1], [0, 0, 1, 0, 0, 0, 1, 0], [1, 0, 1, 0, 1, 0, 1, 1]].map((r) => fed(r));

describe("a claim's moments", () => {
  it("names each one", () => {
    expect(STAGES.map((c) => momentOf(c)?.headline)).toEqual(["Locked in.", "1 for 1.", "0 for 1.", "3 of 4.", "1 of 2.", "Called it.", "Busted.", "Too close."]);
    expect(momentOf(fed([1]), true)?.headline).toBe("Fed day.");
  });
  it("says what ordinary days would score from the first result on, and what luck does at the end", () => {
    for (const c of STAGES.slice(1)) expect(momentOf(c)?.line).toMatch(/ordinary days? would score/i);
    for (const c of STAGES.slice(5)) expect(momentOf(c)?.line).toMatch(/Luck alone .* (1 time in 7|7 times in 10)\./);
  });
  it("calls it halfway only at the halfway point", () => {
    expect(momentOf(STAGES[3]!)?.line).toContain("Halfway there.");
    expect(momentOf(STAGES[4]!)?.line).toContain("Six to go.");
  });
  it("never names a cause, gives advice or claims proof", () => {
    const all = STAGES.flatMap((c) => [momentOf(c)?.line, momentOf(c, true)?.line, scoreLine(c), scoreNote(c), questionOf(c)]).join(" ");
    expect(all).not.toMatch(/because|caused|drove|makes|prove|\bbuy\b|\bsell\b|\$|loser|wrong/i);
  });
  it("has no card where a score would mean nothing: drafts, replaced claims, controls and up or down claims", () => {
    expect(momentOf(fed([], { status: "Draft" }))).toBeNull();
    expect(momentOf(fed([], { superseded_by: "clm_fed_v2" }))).toBeNull();
    expect(momentOf(fed([], { score: null }))).toBeNull();
    expect(momentOf(makeClaim("clm_x_v1", { status: "Proposed", score: fed([]).score }))).toBeNull();
  });
  it("shows no hit count for an up or down claim, where we do not know what luck gives", () => {
    const up = makeClaim("clm_x_v1", { forward_log: fed([1, 0]).forward_log });
    expect(scoreLine(up)).toBe("2 of 8 results in");
    expect(scoreNote(up)).not.toMatch(/ordinary/i);
  });
  it("knows an event day by the date in New York", () => {
    const c = fed([], { forward_log: [{ ...fed([1]).forward_log[0]!, event_date: "2027-01-27", status: "open", hit: null, value: null, counted: false }] });
    expect(isEventDay(c, new Date("2027-01-27T04:30:00Z"))).toBe(false); // still the 26th there
    expect(isEventDay(c, new Date("2027-01-28T04:30:00Z"))).toBe(true); // still the 27th there
  });
});

describe("the numbers in words", () => {
  it("splits an odd number of ordinary days honestly", () => {
    expect([ordinaryScore(4), ordinaryScore(5)]).toEqual(["about 2", "2 or 3"]);
  });
  it("does not round nearly every day up to every day", () => {
    const c = fed([]);
    expect(sizeText(c, 0.498)).toBe("It moved more than on 99% of normal days");
    expect(sizeText(c, 0.5)).toBe("It moved more than on any normal day we compare with");
    expect(sizeText(c, -0.18)).toBe("It moved more than on only 32% of normal days");
    expect(sizeText(c, -0.5)).toBe("It moved less than on any normal day we compare with");
  });
});

describe("the basin", () => {
  it("fills from the bottom, stripes a miss, and has a wave only until it is full", () => {
    const part = basinShapes(["hit", "miss", "empty", "empty"]);
    expect(part.filled.map((l) => l.striped)).toEqual([false, true]);
    expect(part.filled[0]!.d).not.toContain("C");
    expect(part.filled[1]!.d).toContain("C");
    expect(part.dotted.match(/M/g)).toHaveLength(1);
    const full = basinShapes(["hit", "miss"]);
    expect(full.filled.some((l) => l.d.includes("C"))).toBe(false);
    expect(full.dotted).toBe("");
  });
  it("is described in words", () => {
    expect(basinText(["hit", "hit", "hit", "miss", "empty", "empty", "empty", "empty"])).toBe("4 of 8 results in, 3 as claimed");
  });
});

describe("story cards", () => {
  const measure = (t: string, size: number) => t.length * size * 0.56;
  it("wrap to the width they are given", () => {
    for (const l of fit("one two three four five six", 10, 400, 60, measure)) expect(measure(l, 10)).toBeLessThanOrEqual(60);
  });
  it("keep words clear of the parts of a story that apps cover, and above the basin", () => {
    for (const c of STAGES)
      for (const day of [false, true]) {
        const doc = new DOMParser().parseFromString(storySvg(momentOf(c, day)!, "mcmuf.github.io/Spillover", measure), "image/svg+xml");
        expect(doc.querySelector("parsererror")).toBeNull();
        for (const t of doc.querySelectorAll("text")) {
          const y = Number(t.getAttribute("y"));
          expect(y - Number(t.getAttribute("font-size")) * 0.8).toBeGreaterThan(250);
          expect(y).toBeLessThan(1700);
        }
      }
  });
  it("have words that stand out from their background", () => {
    for (const { bg, main, text } of Object.values(LOOK)) {
      expect(contrast(bg, main)).toBeGreaterThan(4.5);
      expect(contrast(bg, text)).toBeGreaterThan(4.5);
    }
  });
});

describe("the preview a link shows", () => {
  it("keeps every line clear of the one below, at any width of letter and any stage", () => {
    const colours = { bg: "#000000", fg: "#ffffff", muted: "#999999", accent: "#8888ff", backdrop: "#000000", line: "#333333" };
    for (const wide of [0.45, 0.52, 0.58, 0.64]) {
      for (const c of STAGES) {
        const svg = previewSvg(c, colours, "", (s, size) => s.length * size * wide);
        const rows = [...svg.matchAll(/<text x="64" y="([\d.]+)"[^>]*font-size="([\d.]+)"/g)].map((m) => ({ y: Number(m[1]), size: Number(m[2]) }));
        expect(rows.length).toBeGreaterThan(3);
        rows.slice(1).forEach((r, i) => expect(r.y - rows[i]!.y).toBeGreaterThanOrEqual(r.size));
        expect(rows.at(-1)!.y).toBe(580);
      }
    }
  });
});

describe("the same moments from the other side", () => {
  const no = STAGES.map((c) => momentOf(c, false, true)!);
  it("turns one side's win into the other's loss, and leaves a tie alone", () => {
    expect(no.map((m) => m.headline)).toEqual(["Locked in.", "0 for 1.", "1 for 1.", "1 of 4.", "1 of 2.", "Busted.", "Called it.", "Too close."]);
    expect(no[1]!.layers[0]).toBe("miss");
    expect(no[2]!.layers[0]).toBe("hit");
  });
  it("says which side it is, and keeps the facts the same", () => {
    for (const m of [...no, momentOf(STAGES[0]!, true, true)!]) expect(m.line).toMatch(/This side (says|said) no\./);
    expect(no[6]!.line).toContain("moved more than usual on 2 of 8 Fed days");
    expect(momentOf(STAGES[6]!)!.line).toContain("moved more than usual on 2 of 8 Fed days");
  });
  it("keeps every rule the first side has", () => {
    for (const m of no.slice(1)) expect(m.line).toMatch(/ordinary days? would score/i);
    for (const m of no.slice(5)) expect(m.line).toMatch(/Luck alone .* (1 time in 7|7 times in 10)\./);
    expect(no.map((m) => m.line).join(" ")).not.toMatch(/because|caused|drove|makes|prove|\bbuy\b|\bsell\b|\$|loser|wrong/i);
  });
});
