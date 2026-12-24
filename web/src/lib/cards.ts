import type { Preview, SiteClaim } from "../generated/site";
import type { Art } from "./art";
import { basinShapes, HEX } from "./basin";
import { countedRows, liveSlots, pastBars, type Slot } from "./card";
import { questionOf, scoreLine, scoreNote, type Moment, type MomentKind } from "./moments";
import { pastAnswer } from "./plain";
import { face, type Face } from "./prerender";

/**
 * The pictures people share, as SVG: a tall story card for each moment in a claim's life, and the wide
 * cards a link shows. Drawn at build time from the engine's record. A picture never changes after it is
 * saved, so each one is a snapshot and its link leads to the live page.
 */

/** Width of a piece of text, in pixels. The build measures with the real font. */
export type Measure = (text: string, size: number, weight: Face) => number;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const INK = "#0a0a0a";
const SAGE = "#8fc4a3";
const BONE = "#f5f5f5";

/** Background, headline and basin, and small text, for each moment. */
export const LOOK: Record<MomentKind, { bg: string; main: string; text: string }> = {
  locked: { bg: INK, main: SAGE, text: BONE },
  day: { bg: SAGE, main: INK, text: INK },
  result: { bg: "#d5e6da", main: INK, text: INK },
  running: { bg: "#16352a", main: SAGE, text: BONE },
  called_it: { bg: SAGE, main: INK, text: INK },
  busted: { bg: "#e8836b", main: INK, text: INK },
  too_close: { bg: BONE, main: INK, text: INK },
};

/** Break text into lines no wider than `width`. */
export function fit(text: string, size: number, weight: Face, width: number, measure: Measure): string[] {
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

/** The same number of lines, with their ends as even as they go, so no word is left alone on the last. */
export function even(text: string, size: number, weight: Face, width: number, measure: Measure): string[] {
  const lines = fit(text, size, weight, width, measure);
  let best = lines;
  for (let w = width * 0.97; w > width / 2; w *= 0.97) {
    const next = fit(text, size, weight, w, measure);
    if (next.length > lines.length) break;
    best = next;
  }
  return best;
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

const words = (x: number, y: number, size: number, weight: Face, fill: string, s: string, extra = "") =>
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

/** The two wide cards: how the live test is going, and what happened every past time. */
export type CardKind = "score" | "past";
export const cardImage = (id: string, kind: CardKind) => `share/${id}-${kind}.jpg`;

/** The cards a claim has. The first is the one its own address shows: the score, once there is one. */
export function cardsOf(item: SiteClaim, previews: Preview[]): CardKind[] {
  if (!pastAnswer(item, previews)) return ["score"];
  return countedRows(item).length ? ["score", "past"] : ["past", "score"];
}

/** Where a card's words sit. Phones show a card about 350 wide, so even its small print is set large. */
const COL = { x: 524, w: 628, right: 1152 };
const PALE = "#e4e4e4";

interface Stat {
  value: string;
  words: string;
  corner: string;
  pill: { text: string; clear: boolean } | null;
  /** Draws the chart in a band this tall, with its top at `y`. */
  tall: number;
  chart: (y: number) => string;
}

/** One block per result the test needs: filled went as claimed, outlined did not, faint is still to come. */
function blocks(slots: Slot[], color: string, y: number, h: number): string {
  const gap = 8;
  const w = (COL.w + gap) / slots.length - gap;
  return slots
    .map((s, i) => {
      const at = `x="${COL.x + i * (w + gap) + (s === "miss" ? 1.5 : 0)}" y="${y + (s === "miss" ? 1.5 : 0)}" width="${w - (s === "miss" ? 3 : 0)}" height="${h - (s === "miss" ? 3 : 0)}" rx="${Math.min(7, w / 3)}"`;
      return s === "hit" ? `<rect ${at} fill="${color}"/>` : s === "miss" ? `<rect ${at} fill="none" stroke="${color}" stroke-width="3"/>` : `<rect ${at} fill="#ffffff" fill-opacity="0.16"/>`;
    })
    .join("");
}

/** Every past event, oldest first; the dashed line is a normal day. */
function bars(item: SiteClaim, color: string, y: number, h: number): string {
  const past = pastBars(item);
  const step = Math.min(24, COL.w / past.bars.length);
  const w = Math.max(1, step - Math.min(3, step * 0.35));
  const drawn = past.bars.map((b, i) => {
    const from = past.centered ? Math.min(b.level, 0.5) : 0;
    const tall = Math.max(0.03, past.centered ? Math.abs(b.level - 0.5) : b.level);
    return `<rect x="${(COL.x + i * step).toFixed(1)}" y="${(y + h * (1 - from - tall)).toFixed(1)}" width="${w.toFixed(1)}" height="${(h * tall).toFixed(1)}" rx="1" fill="${b.over ? color : "#ffffff"}"${b.over ? "" : ` fill-opacity="0.3"`}/>`;
  });
  return `${drawn.join("")}<path d="M${COL.x} ${y + h / 2} H${COL.right}" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2" stroke-dasharray="6 7"/>`;
}

function statOf(item: SiteClaim, kind: CardKind, previews: Preview[], color: string): Stat {
  const past = kind === "past" ? pastAnswer(item, previews) : null;
  if (past) {
    const n = item.backtest!.n_effective;
    return { value: past.number, words: past.about, corner: `${n} past ${n === 1 ? "event" : "events"}`, pill: { text: past.label, clear: past.clear }, tall: 88, chart: (y) => bars(item, color, y, 88) };
  }
  const { slots } = liveSlots(item);
  const n = countedRows(item).length;
  const draft = item.status === "Draft";
  return {
    value: draft ? "Not registered yet" : scoreLine(item),
    words: draft ? "Still a draft, so it can change." : item.superseded_by ? "A newer version replaced this claim." : scoreNote(item),
    corner: `${n} of ${slots.length} results in`,
    pill: null,
    tall: 30,
    chart: (y) => blocks(slots, color, y, 30),
  };
}

/**
 * 1200 by 630: the card a link to the claim shows on X and in messages. The claim's print in a frame, its
 * question, one number with what a normal day gives, and a small chart. `picture` is the print's address.
 */
export function cardSvg(item: SiteClaim, kind: CardKind, previews: Preview[], art: Pick<Art, "sheet" | "glow">, picture: string, measure: Measure): string {
  const s = statOf(item, kind, previews, art.glow);
  const words_ = item.backtest?.data_synthetic ? `Demo data, not real markets. ${s.words}` : s.words;
  const note = even(words_, 29, 400, COL.w, measure);
  // The largest title that leaves room for the number, its words, the chart and the foot of the card.
  const layout = (size: number) => {
    const ask = even(questionOf(item), size, "serif", COL.w, measure);
    const top = 48 + size * 0.76;
    const value = top + (ask.length - 1) * size * 1.06 + 112;
    const said = value + 46;
    const chart = said + (note.length - 1) * 37 + 26;
    return { size, ask, top, value, said, chart, end: chart + s.tall };
  };
  const at = [68, 64, 60, 56, 52, 48, 44, 40].map(layout).find((l) => l.end <= 508) ?? layout(36);
  // Anything left over goes above the number, so the card is filled from top to bottom.
  const drop = Math.max(0, 508 - at.end);
  const valueSize = Math.min(78, Math.floor(((COL.w - (s.pill ? measure(s.pill.text, 25, 500) + 68 : 0)) / measure(s.value, 100, 600)) * 100));
  const pill = s.pill && measure(s.pill.text, 25, 500) + 42;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${art.sheet}"/>`,
    `<defs><clipPath id="frame"><rect x="48" y="48" width="432" height="534" rx="22"/></clipPath></defs>`,
    `<g clip-path="url(#frame)"><image x="-3" y="48" width="534" height="534" href="${picture}"/></g>`,
    ...at.ask.map((l, i) => words(COL.x, at.top + i * at.size * 1.06, at.size, "serif", "#ffffff", l, ` letter-spacing="${at.size * -0.02}"`)),
    words(COL.x, at.value + drop, valueSize, 600, art.glow, s.value, ` letter-spacing="${valueSize * -0.035}"`),
    s.pill && pill
      ? `<rect x="${COL.right - pill}" y="${at.value + drop - 44}" width="${pill}" height="50" rx="25" fill="${s.pill.clear ? art.glow : "#000000"}"${s.pill.clear ? "" : ` fill-opacity="0.35"`}/>${words(COL.right - pill / 2, at.value + drop - 10, 25, 500, s.pill.clear ? INK : "#ffffff", s.pill.text, ` text-anchor="middle"`)}`
      : "",
    ...note.map((l, i) => words(COL.x, at.said + drop + i * 37, 29, 400, PALE, l)),
    s.chart(at.chart + drop),
    words(COL.x, 582, 32, 600, "#ffffff", "Spillover"),
    words(COL.right, 556, 22, 400, PALE, s.corner, ` text-anchor="end"`),
    words(COL.right, 582, 22, 400, PALE, "Research, not investment advice", ` text-anchor="end"`),
    `</svg>`,
  ].join("");
}
