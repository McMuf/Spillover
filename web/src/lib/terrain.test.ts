import { describe, expect, it } from "vitest";
import { contrast } from "../design/tokens";
import type { Lookup } from "../generated/site";
import { ART } from "./art";
import { COLS, heat, profile } from "./terrain";

const withRanks = (ranks: number[]) => ({ events: ranks.map((size_rank, i) => ({ event_id: `e${i}`, size_rank, shared_with: [], bigger: size_rank > 0.5, move: 0, date: "2025-01-01" })) }) as unknown as Lookup;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("the surface of past moves", () => {
  it("is flat at one when moves are like ordinary days, right up to the ends", () => {
    for (const v of profile(withRanks(Array.from({ length: 400 }, (_, i) => (i + 0.5) / 400)))) expect(v).toBeCloseTo(1, 1);
  });
  it("rises where moves of that size came up more often, and always averages one", () => {
    const p = profile(withRanks([0.8, 0.85, 0.9, 0.95, 0.99, 0.4]));
    expect(p[Math.round(COLS * 0.9)]!).toBeGreaterThan(1.8);
    expect(p[0]!).toBeLessThan(0.5);
    expect(mean(p)).toBeCloseTo(1, 1);
  });
  it("gets lighter as it gets higher, so the order survives without colour", () => {
    const light = [0.4, 0.8, 1.1, 1.5, 2].map((v) => {
      const [r, g, b] = heat(v).match(/\d+/g)!.map(Number) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
    expect(light).toEqual([...light].sort((a, b) => a - b));
    expect(heat(9)).toBe(heat(2));
  });
});

describe("the pictures", () => {
  it("each say who made them and where the scan is, and leave their words readable", () => {
    for (const a of Object.values(ART)) {
      expect(a.credits.length).toBeGreaterThan(0);
      for (const c of a.credits) {
        expect(c.by.length).toBeGreaterThan(30);
        expect(c.source).toMatch(/^https:\/\/(wellcomecollection\.org\/works|commons\.wikimedia\.org\/wiki|clevelandart\.org\/art)\//);
      }
      // Pale words are printed straight onto the sheet (see .sheet in index.css).
      for (const ink of ["#f4f0e4", "#e2ddcd", "#f3cf97"]) expect(contrast(ink, a.sheet)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
