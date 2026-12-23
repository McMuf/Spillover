import type { Lookup } from "../generated/site";
import { isCounted } from "./lookup";

/**
 * The shape of past moves, for the surface on the compare page. For one report and market it says how
 * often each size of move came up, next to ordinary days: 1 is as often as on ordinary days, 2 is twice as
 * often. Ordinary days are flat at 1 by definition, because sizes are ranked among them.
 */

/** How far each event's weight is spread, in rank. Wide enough that no single event makes a hill. */
const SPREAD = 0.1;
export const COLS = 44;

export function profile(l: Lookup, cols = COLS): number[] {
  const ranks = l.events.filter(isCounted).map((e) => e.size_rank!);
  const bump = (d: number) => Math.exp((-d * d) / (2 * SPREAD * SPREAD)) / (SPREAD * Math.sqrt(2 * Math.PI));
  return Array.from({ length: cols + 1 }, (_, i) => {
    const x = i / cols;
    // Weight that would fall past either end is folded back in, so the ends are not lower than they should be.
    return ranks.reduce((sum, r) => sum + bump(x - r) + bump(x + r) + bump(2 - x - r), 0) / Math.max(1, ranks.length);
  });
}

/** Low to high: slate, teal, moss, ochre, straw. The map's own colours, each lighter than the last. */
const STOPS: [number, [number, number, number]][] = [
  [0.5, [28, 48, 62]],
  [0.8, [42, 88, 94]],
  [1.1, [104, 128, 84]],
  [1.55, [214, 158, 78]],
  [2, [246, 222, 164]],
];
export function heat(v: number): string {
  const k = Math.min(STOPS.at(-1)![0], Math.max(STOPS[0]![0], v));
  const i = Math.max(1, STOPS.findIndex(([s]) => s >= k));
  const [a, from] = STOPS[i - 1]!;
  const [b, to] = STOPS[i]!;
  return `rgb(${from.map((c, j) => Math.round(c + ((to[j]! - c) * (k - a)) / (b - a))).join(" ")})`;
}
