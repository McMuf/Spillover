import type { SiteClaim } from "../generated/site";
import { basinShapes, HEX } from "./basin";
import { layersOf, liveSlots, type Slot } from "./card";
import { questionOf, scoreLine, scoreNote, type Moment, type MomentKind } from "./moments";
import { face, type ShareColors } from "./prerender";

/**
 * The pictures people share, as SVG: a tall story card for each moment in a claim's life, and the wide
 * preview a link shows. Drawn at build time from the engine's record. A picture never changes after it is
 * saved, so each one is a snapshot and its link leads to the live page.
 */

/** Width of a piece of text in Geist, in pixels. The build measures with the real font. */
export type Measure = (text: string, size: number, weight: number) => number;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const INK = "#141413";
const LIME = "#c5ef4a";
const BONE = "#ededea";

/** Background, headline and basin, and small text, for each moment. */
export const LOOK: Record<MomentKind, { bg: string; main: string; text: string }> = {
  locked: { bg: INK, main: LIME, text: BONE },
  day: { bg: LIME, main: INK, text: INK },
  result: { bg: "#8fb8ff", main: INK, text: INK },
  running: { bg: "#2b3313", main: LIME, text: BONE },
  called_it: { bg: LIME, main: INK, text: INK },
  busted: { bg: "#ff7a7a", main: INK, text: INK },
  too_close: { bg: BONE, main: INK, text: INK },
};

/** Break text into lines no wider than `width`. */
export function fit(text: string, size: number, weight: number, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const longer = line ? `${line} ${w}` : w;
    if (line && measure(longer, size, weight) > width) {
      lines.push(line);
      line = w;
    } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

function basinSvg(layers: Slot[], color: string): string {
  const { filled, dotted } = basinShapes(layers);
  return [
    `<defs><clipPath id="hex"><path d="${HEX}"/></clipPath>`,
    `<pattern id="missed" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="26" fill="${color}"/></pattern></defs>`,
    `<g clip-path="url(#hex)">`,
    ...filled.map((l) => `<path d="${l.d}" fill="${l.striped ? "url(#missed)" : color}"/>`),
    dotted && `<path d="${dotted}" fill="none" stroke="${color}" stroke-opacity="0.4" stroke-width="4" stroke-dasharray="4 18" stroke-linecap="round"/>`,
    `</g><path d="${HEX}" fill="none" stroke="${color}" stroke-width="26" stroke-linejoin="round"/>`,
  ].join("");
}

const words = (x: number, y: number, size: number, weight: number, fill: string, s: string, extra = "") =>
  `<text x="${x}" y="${y}" ${face(weight)} font-size="${size}" fill="${fill}"${extra}>${esc(s)}</text>`;

const TIGHT = -0.055;
/** Where the hexagon and its outline end; it shrinks towards this point when the words need more room. */
const FOOT = 1723;
const HEIGHT = 886;

/** 1080 by 1920. Apps cover the top 250 and bottom 220 pixels, so words stay out of both. */
export function storySvg(m: Moment, site: string, measure: Measure): string {
  const c = LOOK[m.kind];
  const natural = measure(m.headline, 100, 800) + (m.headline.length - 1) * TIGHT * 100;
  const big = Math.min(272, Math.floor((908 / natural) * 100));
  const headY = 330 + big * 0.82;
  const line = 60;
  const body = fit(m.line, 48, 500, 920, measure);
  const bodyY = headY + 96;
  const top = bodyY + (body.length - 1) * line + 60;
  const scale = Math.min(1, (FOOT - top) / HEIGHT);
  const placed = `translate(${540 * (1 - scale)} ${FOOT * (1 - scale)}) scale(${scale})`;
  const basin = basinSvg(m.layers, c.main);
  const shape = {
    called_it: `<g transform="${placed}">${basin}<path d="M905 1062 C985 1050 1010 1120 1010 1240 V2100" fill="none" stroke="${c.main}" stroke-width="92" stroke-linecap="round"/></g><path d="M0 1850 C180 1800 330 1890 540 1846 S900 1800 1080 1846 V1920 H0 Z" fill="${c.main}"/>`,
    busted: `<g transform="${placed}"><g transform="rotate(-17 540 1280)">${basin}</g></g><path d="M0 1836 C160 1790 300 1870 470 1836 S760 1816 860 1880 C880 1900 890 1910 900 1920 H0 Z" fill="${c.main}"/>`,
    // The ring around the drop keeps it visible once the layers have reached it.
    day: `<g transform="${placed}">${basin}<path d="M540 900 C590 985 640 1040 640 1110 A100 100 0 0 1 440 1110 C440 1040 490 985 540 900 Z" fill="${c.main}" stroke="${c.bg}" stroke-width="28" paint-order="stroke"/></g>`,
  }[m.kind as string];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><rect width="1080" height="1920" fill="${c.bg}"/>`,
    words(80, 286, 36, 600, c.text, "Spillover"),
    words(1000, 286, 32, 500, c.text, site, ` text-anchor="end"`),
    words(80, headY, big, 800, c.main, m.headline, ` letter-spacing="${big * TIGHT}"`),
    ...body.map((s, i) => words(80, bodyY + i * line, 48, 500, c.text, s)),
    shape ?? `<g transform="${placed}">${basin}</g>`,
    `</svg>`,
  ].join("");
}

/** 1200 by 630: what a link to the claim shows, in the site's own colours. */
export function previewSvg(item: SiteClaim, c: ShareColors, mark: string, measure: Measure): string {
  const width = 640;
  const note = fit(item.backtest?.data_synthetic ? "Demo data, not real markets." : (scoreNote(item).match(/^[^.]*\./)?.[0] ?? ""), 28, 400, width, measure).slice(0, 2);
  // The largest question that still leaves a clear gap between the last note line and the disclaimer.
  const layout = (size: number) => {
    const ask = fit(questionOf(item), size, 800, width, measure);
    const top = 190 + size * 0.5;
    return { size, ask, top, below: top + (ask.length - 1) * size * 1.08 + 72 };
  };
  const fits = (l: ReturnType<typeof layout>) => l.below + 44 + (note.length - 1) * 36 <= 536;
  const { size, ask, top, below } = [68, 60, 52, 46].map(layout).find(fits) ?? layout(40);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${c.bg}"/>`,
    `<g transform="translate(64 60) scale(1.5)">${mark}</g>`,
    words(126, 95, 32, 600, c.fg, "Spillover"),
    ...ask.map((s, i) => words(64, top + i * size * 1.08, size, 800, c.fg, s, ` letter-spacing="${size * -0.03}"`)),
    words(64, below, 36, 600, c.accent, `${scoreLine(item)}.`),
    ...note.map((s, i) => words(64, below + 44 + i * 36, 28, 400, c.muted, s)),
    words(64, 580, 22, 400, c.muted, "Research, not investment advice"),
    `<g transform="translate(742 72) scale(0.534) translate(-140 -825)">${basinSvg(layersOf(liveSlots(item).slots).layers, c.accent)}</g>`,
    `</svg>`,
  ].join("");
}
