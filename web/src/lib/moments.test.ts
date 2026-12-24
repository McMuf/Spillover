import type { SiteClaim } from "../generated/site";
import { describe, expect, it } from "vitest";
import { liveClaim as fed, makeClaim } from "../test-utils";
import { basinShapes, basinText } from "./basin";
import { ART } from "./art";
import { cardsOf, cardSvg, even, fit, TALL, tallImage, tallSvg, type TallCard } from "./cards";
import { contrast } from "../design/tokens";
import { eventSoon, isEventDay, momentOf, ordinaryScore, questionOf, scoreLine, scoreNote, sizeText } from "./moments";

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

describe("the tall cards", () => {
  const measure = (wide: number) => (t: string, size: number) => t.length * size * wide;
  const draw = (c: SiteClaim, card: TallCard, wide = 0.52) => {
    const doc = new DOMParser().parseFromString(tallSvg(c, card, momentOf(c, card.day, card.no), [], ART.cpi, "data:,", "mcmuf.github.io/Spillover", measure(wide)), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    return doc;
  };
  const CARDS = (["story", "post"] as const).flatMap((shape): TallCard[] => [{ kind: "past", shape }, ...[false, true].flatMap((day) => [false, true].map((no): TallCard => ({ kind: "score", shape, day, no })))]);

  it("wrap to the width they are given", () => {
    for (const l of fit("one two three four five six", 10, 400, 60, measure(0.56))) expect(measure(0.56)(l, 10)).toBeLessThanOrEqual(60);
  });
  it("keep words clear of each other, of the print, and of the parts of a story that apps cover", () => {
    for (const wide of [0.42, 0.5, 0.56])
      for (const c of STAGES)
        for (const card of CARDS) {
          const doc = draw(c, card, wide);
          const print = doc.querySelector("clipPath rect")!;
          const under = Number(print.getAttribute("y")) + Number(print.getAttribute("height"));
          expect(Number(print.getAttribute("height"))).toBeGreaterThan(card.shape === "story" ? 400 : 230);
          const rows = [...doc.querySelectorAll('text[x="80"]')].map((t) => ({ y: Number(t.getAttribute("y")), size: Number(t.getAttribute("font-size")) }));
          expect(rows[0]!.y - rows[0]!.size * 0.8).toBeGreaterThan(under);
          rows.slice(1).forEach((r, i) => expect(r.y - rows[i]!.y).toBeGreaterThanOrEqual(r.size));
          expect(rows.at(-1)!.y).toBe(TALL[card.shape].foot);
        }
    expect(TALL.story.top).toBeGreaterThan(250);
    expect(TALL.story.foot).toBeLessThan(1700);
  });
  it("ask the claim's question once, and say which side it is for", () => {
    const text = (card: TallCard) => [...draw(STAGES[3]!, card).querySelectorAll("text")].map((t) => t.textContent).join(" ");
    const yes = text({ kind: "score", shape: "post" });
    expect(yes.split(questionOf(STAGES[3]!))).toHaveLength(2);
    expect(yes).toContain("3 of 4.");
    expect(yes).toMatch(/ordinary days would score about 2/);
    expect(text({ kind: "score", shape: "post", no: true })).toMatch(/1 of 4\. .*This side says no\./);
  });
  it("have a file of their own for each side, day and shape", () => {
    const names = CARDS.map((c) => tallImage("clm_x", c));
    expect(new Set(names).size).toBe(names.length);
    expect(tallImage("clm_x", { kind: "past", shape: "post", no: true })).toBe("share/clm_x-past-post.jpg");
  });
  it("are drawn for an event day only when one is near", () => {
    const c = fed([], { forward_log: [{ ...fed([1]).forward_log[0]!, event_date: "2027-01-27", status: "open", hit: null, value: null, counted: false }] });
    expect(eventSoon(c, new Date("2027-01-26T12:00:00Z"))).toBe(true);
    expect(eventSoon(c, new Date("2027-01-10T12:00:00Z"))).toBe(false);
  });
});

describe("the cards a link shows", () => {
  const draw = (c: SiteClaim, kind: "score" | "past", wide = 0.52) => {
    const doc = new DOMParser().parseFromString(cardSvg(c, kind, [], ART.jobs, "data:,", (s, size) => s.length * size * wide), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    return doc;
  };
  const said = (c: SiteClaim, kind: "score" | "past") => [...draw(c, kind).querySelectorAll("text")].map((t) => t.textContent).join(" ");

  it("keep every line clear of the one below and inside the card, at any width of letter and any stage", () => {
    for (const wide of [0.42, 0.5, 0.56])
      for (const c of STAGES)
        for (const kind of ["score", "past"] as const) {
          const rows = [...draw(c, kind, wide).querySelectorAll('text[x="524"]')].map((t) => ({ y: Number(t.getAttribute("y")), size: Number(t.getAttribute("font-size")) }));
          expect(rows.length).toBeGreaterThan(3);
          rows.slice(1).forEach((r, i) => expect(r.y - rows[i]!.y).toBeGreaterThanOrEqual(r.size));
          expect(rows.at(-1)!.y).toBe(582);
        }
  });
  it("name the claim and set its number beside what a normal day gives", () => {
    const c = STAGES[3]!;
    expect(said(c, "score")).toContain("3 of 4 so far");
    expect(said(c, "score")).toMatch(/ordinary days would score about 2/i);
    expect(said(c, "past")).toMatch(/50% is typical|0% is typical/);
    for (const kind of ["score", "past"] as const) {
      expect(said(c, kind).replace(/\s+/g, " ")).toContain(questionOf(c));
      expect(said(c, kind)).toContain("Research, not investment advice");
      expect(said(c, kind)).not.toMatch(/because|caused|drove|proof|\bbuy\b|\bsell\b/i);
    }
  });
  it("draw one block per result needed: filled, outlined, or still to come", () => {
    const at = [...draw(STAGES[3]!, "score").querySelectorAll("rect[rx='7']")];
    expect(at).toHaveLength(8);
    expect(at.filter((r) => r.getAttribute("fill") === ART.jobs.glow)).toHaveLength(3);
    expect(at.filter((r) => r.getAttribute("stroke"))).toHaveLength(1);
  });
  it("lead with the score once there is one, and with the past until then", () => {
    expect(cardsOf(STAGES[0]!, [])).toEqual(["past", "score"]);
    expect(cardsOf(STAGES[3]!, [])).toEqual(["score", "past"]);
    expect(cardsOf({ ...STAGES[0]!, backtest: null }, [])).toEqual(["score"]);
  });
  it("have words that stand out from every sheet", () => {
    for (const art of [ART.fed, ART.cpi, ART.jobs, ART.news])
      for (const ink of [art.glow, "#e4e4e4"]) expect(contrast(art.sheet, ink)).toBeGreaterThan(4.5);
  });
  it("leave no word alone on the last line when it can be helped", () => {
    expect(even("aaa bbb ccc ddd e", 10, 400, 150, (s) => s.length * 10)).toEqual(["aaa bbb", "ccc ddd e"]);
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
