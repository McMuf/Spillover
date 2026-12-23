/**
 * Design tokens. Spillover has one theme: dark. Cards a shade lighter than the page carry the structure,
 * so there are no frames inside frames. No switcher.
 *
 * Components use semantic names (bg, fg, accent...) through CSS variables, never raw colors.
 * One blue, the water in the mark, carries the data. Buttons are paper, the colour of the old prints that
 * are the only other colour on the site (see lib/art.ts). Green and red mean up and down
 * (or a hit and a miss) and nothing else, so they never compete with it.
 */

export type ThemeName = "dark";

export interface ColorTokens {
  /** The plane behind everything. */
  backdrop: string;
  /** Text set directly on the backdrop. */
  onBackdrop: string;
  /** Page background: near-black. */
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
  /** Light blue for links, focus, chart marks and the Proposed status (readable as text). */
  accent: string;
  onAccent: string;
  /** A deep blue fill for active items, with `fg` or `accent` text on it. */
  accentSoft: string;
  /** Paper, as a fill behind ink: the main button. */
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
    backdrop: "#0b0b0a",
    onBackdrop: "#cfcbc0",
    bg: "#0b0b0a",
    surface: "#141413",
    surfaceAlt: "#201f1c",
    line: "#2b2a26",
    fg: "#f4f1e9",
    muted: "#a5a196",
    accent: "#8dbbea",
    onAccent: "#0a1520",
    accentSoft: "#17283a",
    pop: "#efe9db",
    onPop: "#141413",
    primary: "#efe9db",
    onPrimary: "#141413",
    positive: "#46d39a",
    negative: "#f77d85",
    noticeBg: "#201f1c",
    noticeFg: "#cfcbc0",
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
