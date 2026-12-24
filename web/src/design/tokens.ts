/**
 * Design tokens. Spillover has one theme: dark. Cards a shade lighter than the page carry the structure,
 * so there are no frames inside frames. No switcher.
 *
 * Components use semantic names (bg, fg, accent...) through CSS variables, never raw colors.
 * Black, white and one green: sage carries the data, links and focus, and pine is the main button. Every
 * other colour belongs to the banners and the light at the foot of the page (see lib/art.ts). The bright
 * green and the red mean up and down (or a hit and a miss) and nothing else.
 */

export type ThemeName = "dark";

export interface ColorTokens {
  /** The plane behind everything. */
  backdrop: string;
  /** Text set directly on the backdrop. */
  onBackdrop: string;
  /** Page background: black, softened just enough for text to sit on. */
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
  /** Sage green, for links, focus, chart marks and the Proposed status (readable as text). */
  accent: string;
  onAccent: string;
  /** A dark green fill for active items, with `fg` or `accent` text on it. */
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
    backdrop: "#080808",
    onBackdrop: "#d4d4d4",
    bg: "#080808",
    surface: "#121212",
    surfaceAlt: "#1f1f1f",
    line: "#2a2a2a",
    fg: "#fafafa",
    muted: "#a3a3a3",
    accent: "#8fc4a3",
    onAccent: "#08130c",
    accentSoft: "#17281e",
    pop: "#2f6a50",
    onPop: "#ffffff",
    primary: "#f5f5f5",
    onPrimary: "#121212",
    positive: "#4ade80",
    negative: "#f58a80",
    noticeBg: "#1f1f1f",
    noticeFg: "#d4d4d4",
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
