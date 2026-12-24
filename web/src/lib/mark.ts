/**
 * The browser-tab icon: a disc cut down the middle, with one half slipped past the other, like the seam in
 * the site's pictures. public/favicon.svg is written from this, and a test keeps the two the same.
 */
const BEFORE = "M15.2 2A10.5 10.5 0 0 0 15.2 23Z";
const AFTER = "M16.8 9A10.5 10.5 0 0 1 16.8 30Z";

export function markSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`,
    `<rect width="32" height="32" rx="7" fill="#080808"/>`,
    `<g transform="translate(3.2 3.2) scale(0.8)"><path d="${BEFORE}" fill="#fafafa"/><path d="${AFTER}" fill="#8fc4a3"/></g>`,
    `</svg>`,
  ].join("");
}
