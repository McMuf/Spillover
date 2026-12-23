import type { PageMeta } from "./pages";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * One page's HTML: the built index.html with its own title, description and share tags, and the
 * answer in words, so a link preview, a search engine or a reader without scripts sees it. The app
 * replaces the words once its data has loaded. `siteUrl` ends with a slash.
 */
export function pageHtml(template: string, page: PageMeta, siteUrl: string): string {
  const url = siteUrl + (page.path ? `${page.path}/` : "");
  const image = siteUrl + (page.image ?? "share/spillover.png");
  const head = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.hidden ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Spillover" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n    ");
  const body = `<main class="mx-auto max-w-3xl px-4 py-10"><h1 class="text-2xl font-bold">${esc(page.heading)}</h1><p class="mt-3 text-muted">${esc(page.answer)}</p></main>`;
  const bare = template.replace(/<title>[\s\S]*?<\/title>/, "").replace(/<meta\s+name="description"[\s\S]*?\/>/, "");
  if (!bare.includes('<div id="root"></div>') || !bare.includes("</head>")) throw new Error("index.html has changed shape");
  // Functions, not strings: a "$" in the text must not be read as a replacement pattern.
  return bare.replace("</head>", () => `  ${head}\n  </head>`).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
}

/** Break text into lines of at most `max` characters, ending with an ellipsis if it does not fit. */
export function wrap(text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > max) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  kept[lines - 1] = `${(kept[lines - 1] ?? "").replace(/[\s,.;:]+$/, "")}…`;
  return kept;
}

/** The font files the pictures use. Each weight is a family of its own; asking for "Geist" at 800 gives regular. */
export const FACES: Record<number, string> = { 400: "Geist", 500: "Geist Medium", 600: "Geist SemiBold", 800: "Geist ExtraBold" };
export const face = (weight: keyof typeof FACES) => `font-family="${FACES[weight]}" font-weight="${weight}"`;

export interface ShareColors {
  backdrop: string;
  bg: string;
  line: string;
  fg: string;
  muted: string;
  accent: string;
}

/** The 1200 by 630 share image, as SVG. `mark` is the inner drawing of the 32 by 32 brand mark. */
export function shareSvg(page: Pick<PageMeta, "heading" | "answer">, c: ShareColors, mark: string): string {
  const heading = wrap(page.heading, 42, 3);
  const answer = wrap(page.answer, 66, 4);
  const top = 236;
  const below = top + heading.length * 66 + 20;
  const text = (x: number, y: number, size: number, weight: number, fill: string, s: string) =>
    `<text x="${x}" y="${y}" ${face(weight)} font-size="${size}" fill="${fill}">${esc(s)}</text>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">`,
    `<rect width="1200" height="630" fill="${c.backdrop}"/><rect x="28" y="28" width="1144" height="574" fill="${c.bg}" stroke="${c.line}"/>`,
    `<g transform="translate(80 78) scale(1.75)">${mark}</g>`,
    text(154, 118, 34, 600, c.fg, "Spillover"),
    ...heading.map((s, i) => text(80, top + i * 66, 52, 600, c.fg, s)),
    ...answer.map((s, i) => text(80, below + i * 42, 30, 400, c.muted, s)),
    text(80, 562, 24, 400, c.accent, "Research, not investment advice"),
    `</svg>`,
  ].join("");
}
