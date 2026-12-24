/**
 * Spillover's mark: a disc cut down the middle, with one half slipped past the other. It is the seam in the
 * site's pictures, two halves of one story, and an S. The same drawing is the browser-tab icon
 * (public/favicon.svg, generated from markSvg and checked by a test). Decorative: the word beside it is the name.
 */
export const MARK = { before: "#f4f0e4", after: "#dcab69", tile: "#16352a" };

// Geometry on a 32 by 32 grid: two half discs of radius 10.5, 1.6 apart, one 7 lower than the other.
export const MARK_PATHS = {
  before: "M15.2 2A10.5 10.5 0 0 0 15.2 23Z",
  after: "M16.8 9A10.5 10.5 0 0 1 16.8 30Z",
};

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="shrink-0">
      <path d={MARK_PATHS.before} fill={MARK.before} />
      <path d={MARK_PATHS.after} fill={MARK.after} />
    </svg>
  );
}

/** The mark as a standalone SVG document, for the browser-tab icon. On a dark tile, so light tabs show it too. */
export function markSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`,
    `<rect width="32" height="32" rx="7" fill="${MARK.tile}"/>`,
    `<g transform="translate(3.2 3.2) scale(0.8)"><path d="${MARK_PATHS.before}" fill="${MARK.before}"/><path d="${MARK_PATHS.after}" fill="${MARK.after}"/></g>`,
    `</svg>`,
  ].join("");
}
