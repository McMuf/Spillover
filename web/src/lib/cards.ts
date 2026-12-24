import type { Preview, SiteClaim } from "../generated/site";
import type { Art } from "./art";
import { countedRows, liveSlots, pastBars, type Slot } from "./card";
import { questionOf, scoreLine, scoreNote, type Moment } from "./moments";
import { pastAnswer } from "./plain";
import { face, type Face } from "./prerender";

/**
 * The pictures people share, as SVG: the wide cards a link shows, and tall ones for apps that take a
 * picture but no link. Drawn at build time from the engine's record. A picture never changes after it is
 * saved, so each one is a snapshot and its link leads to the live page.
 */

/** Width of a piece of text, in pixels. The build measures with the real font. */
export type Measure = (text: string, size: number, weight: Face) => number;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const INK = "#0a0a0a";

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

const words = (x: number, y: number, size: number, weight: Face, fill: string, s: string, extra = "") =>
  `<text x="${x}" y="${y}" ${face(weight)} font-size="${size}" fill="${fill}"${extra}>${esc(s)}</text>`;

/** What a card can show: how the live test is going, and what happened every past time. */
export type CardKind = "score" | "past";
export const cardImage = (id: string, kind: CardKind) => `share/${id}-${kind}.jpg`;

/** The cards a claim has. The first is the one its own address shows: the score, once there is one. */
export function cardsOf(item: SiteClaim, previews: Preview[]): CardKind[] {
  if (!pastAnswer(item, previews)) return ["score"];
  return countedRows(item).length ? ["score", "past"] : ["past", "score"];
}

/** Where a wide card's words sit. Phones show a card about 350 wide, so even its small print is set large. */
const WIDE = { x: 524, w: 628 };
type Band = typeof WIDE;
const PALE = "#e4e4e4";

interface Stat {
  value: string;
  words: string;
  corner: string;
  pill: { text: string; clear: boolean } | null;
  /** How tall the chart is on a wide card, and how to draw it at any size. */
  tall: number;
  chart: (at: Band, y: number, h: number) => string;
}

/** One block per result the test needs: filled went as claimed, outlined did not, faint is still to come. */
function blocks(slots: Slot[], color: string, at: Band, y: number, h: number): string {
  const gap = 8;
  const w = (at.w + gap) / slots.length - gap;
  return slots
    .map((s, i) => {
      const box = `x="${at.x + i * (w + gap) + (s === "miss" ? 1.5 : 0)}" y="${y + (s === "miss" ? 1.5 : 0)}" width="${w - (s === "miss" ? 3 : 0)}" height="${h - (s === "miss" ? 3 : 0)}" rx="${Math.min(7, w / 3)}"`;
      return s === "hit" ? `<rect ${box} fill="${color}"/>` : s === "miss" ? `<rect ${box} fill="none" stroke="${color}" stroke-width="3"/>` : `<rect ${box} fill="#ffffff" fill-opacity="0.16"/>`;
    })
    .join("");
}

/** Every past event, oldest first; the dashed line is a normal day. */
function bars(item: SiteClaim, color: string, at: Band, y: number, h: number): string {
  const past = pastBars(item);
  const step = Math.min(24, at.w / past.bars.length);
  const w = Math.max(1, step - Math.min(3, step * 0.35));
  const drawn = past.bars.map((b, i) => {
    const from = past.centered ? Math.min(b.level, 0.5) : 0;
    const tall = Math.max(0.03, past.centered ? Math.abs(b.level - 0.5) : b.level);
    return `<rect x="${(at.x + i * step).toFixed(1)}" y="${(y + h * (1 - from - tall)).toFixed(1)}" width="${w.toFixed(1)}" height="${(h * tall).toFixed(1)}" rx="1" fill="${b.over ? color : "#ffffff"}"${b.over ? "" : ` fill-opacity="0.3"`}/>`;
  });
  return `${drawn.join("")}<path d="M${at.x} ${y + h / 2} H${at.x + at.w}" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2" stroke-dasharray="6 7"/>`;
}

function statOf(item: SiteClaim, kind: CardKind, previews: Preview[], color: string, moment: Moment | null = null): Stat {
  const past = kind === "past" ? pastAnswer(item, previews) : null;
  if (past) {
    const n = item.backtest!.n_effective;
    return { value: past.number, words: past.about, corner: `${n} past ${n === 1 ? "event" : "events"}`, pill: { text: past.label, clear: past.clear }, tall: 88, chart: (at, y, h) => bars(item, color, at, y, h) };
  }
  const { slots } = liveSlots(item);
  const n = countedRows(item).length;
  const corner = `${n} of ${slots.length} results in`;
  // The question is the card's title, so the moment's own words do not ask it again.
  if (moment) return { value: moment.headline, words: moment.line.replace(`${questionOf(item)} `, ""), corner, pill: null, tall: 30, chart: (at, y, h) => blocks(moment.layers, color, at, y, h) };
  const draft = item.status === "Draft";
  return {
    value: draft ? "Not registered yet" : scoreLine(item),
    words: draft ? "Still a draft, so it can change." : item.superseded_by ? "A newer version replaced this claim." : scoreNote(item),
    corner,
    pill: null,
    tall: 30,
    chart: (at, y, h) => blocks(slots, color, at, y, h),
  };
}

/** The words under a card's number, with a plain warning when the site is running on demo data. */
const noteOf = (item: SiteClaim, s: Stat) => (item.backtest?.data_synthetic ? `Demo data, not real markets. ${s.words}` : s.words);

/** The number at the left, and what it adds up to in a pill at the right, on one line. */
function numberLine(s: Stat, at: Band, y: number, most: number, small: number, glow: string, measure: Measure): string {
  const right = at.x + at.w;
  const pill = s.pill && { ...s.pill, w: measure(s.pill.text, small, 500) + small * 1.7, h: small * 2 };
  const size = Math.min(most, Math.floor(((at.w - (pill ? pill.w + small : 0)) / measure(s.value, 100, 600)) * 100));
  const middle = y - size * 0.36;
  return [
    words(at.x, y, size, 600, glow, s.value, ` letter-spacing="${size * -0.035}"`),
    pill &&
      `<rect x="${right - pill.w}" y="${middle - pill.h / 2}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="${pill.clear ? glow : "#000000"}"${pill.clear ? "" : ` fill-opacity="0.35"`}/>${words(right - pill.w / 2, middle + small * 0.35, small, 500, pill.clear ? INK : "#ffffff", pill.text, ` text-anchor="middle"`)}`,
  ].join("");
}

type Sheet = Pick<Art, "sheet" | "glow">;

/**
 * 1200 by 630: the card a link to the claim shows on X, in Discord and in messages. The claim's print in a
 * frame, its question, one number with what a normal day gives, and a small chart. `picture` is the
 * print's address.
 */
export function cardSvg(item: SiteClaim, kind: CardKind, previews: Preview[], art: Sheet, picture: string, measure: Measure): string {
  const s = statOf(item, kind, previews, art.glow);
  const at = WIDE;
  const note = even(noteOf(item, s), 29, 400, at.w, measure);
  // The largest title that leaves room for the number, its words, the chart and the foot of the card.
  const layout = (size: number) => {
    const ask = even(questionOf(item), size, "serif", at.w, measure);
    const top = 48 + size * 0.76;
    const value = top + (ask.length - 1) * size * 1.06 + 112;
    const said = value + 46;
    const chart = said + (note.length - 1) * 37 + 26;
    return { size, ask, top, value, said, chart, end: chart + s.tall };
  };
  const l = [68, 64, 60, 56, 52, 48, 44, 40].map(layout).find((x) => x.end <= 508) ?? layout(36);
  // Anything left over goes above the number, so the card is filled from top to bottom.
  const drop = Math.max(0, 508 - l.end);
  const right = at.x + at.w;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${art.sheet}"/>`,
    `<defs><clipPath id="frame"><rect x="48" y="48" width="432" height="534" rx="22"/></clipPath></defs>`,
    `<g clip-path="url(#frame)"><image x="-3" y="48" width="534" height="534" href="${picture}"/></g>`,
    ...l.ask.map((x, i) => words(at.x, l.top + i * l.size * 1.06, l.size, "serif", "#ffffff", x, ` letter-spacing="${l.size * -0.02}"`)),
    numberLine(s, at, l.value + drop, 78, 25, art.glow, measure),
    ...note.map((x, i) => words(at.x, l.said + drop + i * 37, 29, 400, PALE, x)),
    s.chart(at, l.chart + drop, s.tall),
    words(at.x, 582, 32, 600, "#ffffff", "Spillover"),
    words(right, 556, 22, 400, PALE, s.corner, ` text-anchor="end"`),
    words(right, 582, 22, 400, PALE, "Research, not investment advice", ` text-anchor="end"`),
    `</svg>`,
  ].join("");
}

/**
 * The tall cards, for a story and for a post in the feed. Apps cover the top 250 and bottom 220 pixels of a
 * story, so everything stays between `top` and `foot`.
 */
export const TALL = { story: { height: 1920, top: 264, foot: 1680, print: 560 }, post: { height: 1350, top: 64, foot: 1286, print: 400 } };
export type Shape = keyof typeof TALL;

/** `day`: today is an event day. `no`: for someone who said no, whose score runs the other way. */
export interface TallCard {
  kind: CardKind;
  shape: Shape;
  day?: boolean;
  no?: boolean;
}
export const tallImage = (id: string, c: TallCard) => `share/${id}-${c.kind}${c.kind === "score" ? `${c.day ? "-day" : ""}${c.no ? "-no" : ""}` : ""}-${c.shape}.jpg`;

/** 1080 wide. There is no link to follow from a picture, so it names the site. */
export function tallSvg(item: SiteClaim, c: TallCard, moment: Moment | null, previews: Preview[], art: Sheet, picture: string, site: string, measure: Measure): string {
  const { height, top, foot, print } = TALL[c.shape];
  const at = { x: 80, w: 920 };
  const s = statOf(item, c.kind, previews, art.glow, c.kind === "score" ? moment : null);
  const h = c.kind === "past" ? 130 : 48;
  const note = even(noteOf(item, s), 42, 400, at.w, measure);
  // From the foot up, with the print taking whatever the words leave.
  const chart = foot - 118 - h;
  const said = chart - 44 - (note.length - 1) * 54;
  const value = said - 70;
  const layout = (size: number) => {
    const ask = even(questionOf(item), size, "serif", at.w, measure);
    const last = value - 158;
    const first = last - (ask.length - 1) * size * 1.06;
    return { size, ask, first, print: first - size * 0.76 - 44 - top };
  };
  const l = [100, 94, 88, 82, 76, 70, 64].map(layout).find((x) => x.print >= print) ?? layout(58);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}" viewBox="0 0 1080 ${height}"><rect width="1080" height="${height}" fill="${art.sheet}"/>`,
    `<defs><clipPath id="frame"><rect x="${at.x}" y="${top}" width="${at.w}" height="${l.print}" rx="36"/></clipPath></defs>`,
    `<g clip-path="url(#frame)"><image x="${at.x}" y="${top + Math.min(0, (l.print - at.w) / 2)}" width="${at.w}" height="${at.w}" href="${picture}"/></g>`,
    ...l.ask.map((x, i) => words(at.x, l.first + i * l.size * 1.06, l.size, "serif", "#ffffff", x, ` letter-spacing="${l.size * -0.02}"`)),
    numberLine(s, at, value, 128, 38, art.glow, measure),
    ...note.map((x, i) => words(at.x, said + i * 54, 42, 400, PALE, x)),
    s.chart(at, chart, h),
    words(at.x, foot - 34, 40, 600, "#ffffff", "Spillover"),
    words(at.x, foot, 28, 400, PALE, site),
    words(at.x + at.w, foot - 36, 28, 400, PALE, s.corner, ` text-anchor="end"`),
    words(at.x + at.w, foot, 28, 400, PALE, "Research, not investment advice", ` text-anchor="end"`),
    `</svg>`,
  ].join("");
}
