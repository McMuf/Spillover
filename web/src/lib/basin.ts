import type { Slot } from "./card";

/**
 * The basin: the mark's hexagon, filling by one layer per result from the bottom up. Solid: went as
 * claimed. Striped: did not. Dotted lines: still to come. This works out the shapes once; the page draws
 * them with React and the share images with plain SVG, so they can never look different.
 */

export const HEX = "M540 850 L912.4 1065 L912.4 1495 L540 1710 L167.6 1495 L167.6 1065 Z";
/** Just the hexagon and its outline, for anywhere but the tall card. */
export const VIEW = "140 825 800 910";
const TOP = 850;
const BOTTOM = 1710;
const LEFT = 160;
const RIGHT = 920;

export interface Layer {
  d: string;
  striped: boolean;
  index: number;
}

export function basinShapes(layers: Slot[]): { filled: Layer[]; dotted: string } {
  const h = (BOTTOM - TOP) / layers.length;
  const gap = Math.min(12, h * 0.12);
  const count = layers.findIndex((l) => l === "empty");
  const full = count === -1;
  const n = full ? layers.length : count;
  const filled = layers.slice(0, n).map((l, i): Layer => {
    const y = BOTTOM - (i + 1) * h;
    const foot = i === 0 ? BOTTOM : y + h - gap;
    // The newest layer has a wave on top until the basin is full.
    const wave = !full && i === n - 1;
    const w = Math.min(34, h * 0.32);
    const top = wave ? `M${LEFT} ${y + 8} C290 ${y + 8 - w} 410 ${y + 8 + w * 0.88} 540 ${y + 8} S790 ${y + 8 - w} ${RIGHT} ${y + 8}` : `M${LEFT} ${y} H${RIGHT}`;
    return { d: `${top} V${foot} H${LEFT} Z`, striped: l === "miss", index: i };
  });
  let dotted = "";
  for (let i = Math.max(n, 1); i < layers.length; i++) if (i > n || n === 0) dotted += `M${LEFT} ${BOTTOM - i * h} H${RIGHT} `;
  return { filled, dotted: dotted.trim() };
}

/** What the picture shows, for people who cannot see it. */
export function basinText(slots: Slot[]): string {
  const hits = slots.filter((s) => s === "hit").length;
  const counted = slots.filter((s) => s !== "empty").length;
  return counted === 0 ? `None of ${slots.length} results in yet` : `${counted} of ${slots.length} results in, ${hits} as claimed`;
}
