/**
 * Design tokens. Spillover has one theme: dark. Cards a shade lighter than the page carry the structure,
 * so there are no frames inside frames. No switcher.
 *
 * Components use semantic names (bg, fg, accent...) through CSS variables, never raw colors.
 * Two woods on a night-green ground: oak carries the data, links and focus; pine is the main button. The
 * strong colours belong to the banners (see lib/art.ts). The bright green and the red mean up and down
 * (or a hit and a miss) and nothing else.
 */

export type ThemeName = "dark";

export interface ColorTokens {
  /** The plane behind everything. */
  backdrop: string;
  /** Text set directly on the backdrop. */
  onBackdrop: string;
  /** Page background: near-black, with some pine in it. */
  bg: string;
  /** Cards. */
  surface: string;
  /** Chips, tracks and raised areas inside a card. */
  surfaceAlt: string;
  /** Hairline dividers. */
  line: string;
  /** Text. */
  fg: string;
  muted: string;
  /** Oak, for links, focus, chart marks and the Proposed status (readable as text). */
  accent: string;
  onAccent: string;
  /** A dark oak fill for active items, with `fg` or `accent` text on it. */
  accentSoft: string;
  /** Pine, as a fill behind pale text: the main button. */
  pop: string;
  onPop: string;
  /** Secondary call-to-action buttons: ink pills. */
  primary: string;
  onPrimary: string;
  /** Up: a market number above zero, or a graded hit. */
  positive: string;
  /** Down: a market number below zero, or a graded miss. */
  negative: string;
  noticeBg: string;
  noticeFg: string;
}

export const color: Record<ThemeName, ColorTokens> = {
  dark: {
    backdrop: "#0c110e",
    onBackdrop: "#d3d1c4",
    bg: "#0c110e",
    surface: "#141a16",
    surfaceAlt: "#1f2721",
    line: "#2b342d",
    fg: "#f4f0e4",
    muted: "#a7aa9c",
    accent: "#dcab69",
    onAccent: "#1c1307",
    accentSoft: "#33261a",
    pop: "#2f6a50",
    onPop: "#f7f3e7",
    primary: "#f0eadb",
    onPrimary: "#141a16",
    positive: "#5fd09a",
    negative: "#f58a80",
    noticeBg: "#1f2721",
    noticeFg: "#d3d1c4",
  },
};

export const THEMES: ThemeName[] = ["dark"];

export const radius = { card: "16px", pill: "999px" };
export const font = {
  sans: '"Geist Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  /** Headlines only, at regular weight. */
  display: '"Newsreader Variable", "Iowan Old Style", Georgia, serif',
  mono: '"Geist Mono Variable", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

/** Pairs that must meet WCAG AA (4.5:1) for normal text. Checked by a unit test. */
export const textPairs: ReadonlyArray<readonly [keyof ColorTokens, keyof ColorTokens]> = [
  ["fg", "bg"],
  ["onBackdrop", "backdrop"],
  ["fg", "surface"],
  ["fg", "surfaceAlt"],
  ["fg", "accentSoft"],
  ["muted", "bg"],
  ["muted", "surface"],
  ["muted", "surfaceAlt"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["accent", "surfaceAlt"],
  ["accent", "accentSoft"],
  ["onAccent", "accent"],
  ["onPop", "pop"],
  ["onPrimary", "primary"],
  ["bg", "fg"],
  ["positive", "bg"],
  ["negative", "bg"],
  ["positive", "surface"],
  ["negative", "surface"],
  ["positive", "surfaceAlt"],
  ["negative", "surfaceAlt"],
  ["noticeFg", "noticeBg"],
]

/** WCAG relative luminance and contrast ratio for #rrggbb colors. */
export function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
