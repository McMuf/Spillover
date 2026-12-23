// Runs after `vite build`: writes one HTML file per page, so every address works on a static host and
// has its own title, description and share image. The words come from src/lib/pages.ts.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import { createServer } from "vite";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(web, "dist");
const siteUrl = process.env.SITE_URL ?? "http://localhost:4173/";
if (!siteUrl.endsWith("/")) throw new Error("SITE_URL must end with a slash");

/** The image renderer reads TrueType only, and the font package ships WOFF: the same tables, zipped. */
function woffToTtf(woff) {
  if (woff.readUInt32BE(0) !== 0x774f4646) throw new Error("not a WOFF font");
  const n = woff.readUInt16BE(12);
  const pow = 2 ** Math.floor(Math.log2(n));
  const head = Buffer.alloc(12 + 16 * n);
  woff.copy(head, 0, 4, 8);
  head.writeUInt16BE(n, 4);
  head.writeUInt16BE(pow * 16, 6);
  head.writeUInt16BE(Math.log2(pow), 8);
  head.writeUInt16BE((n - pow) * 16, 10);
  const parts = [head];
  let at = head.length;
  for (let i = 0; i < n; i++) {
    const e = 44 + 20 * i;
    const [offset, zipped, size, checksum] = [4, 8, 12, 16].map((d) => woff.readUInt32BE(e + d));
    const raw = woff.subarray(offset, offset + zipped);
    const table = zipped < size ? inflateSync(raw) : raw;
    woff.copy(head, 12 + 16 * i, e, e + 4);
    head.writeUInt32BE(checksum, 16 + 16 * i);
    head.writeUInt32BE(at, 20 + 16 * i);
    head.writeUInt32BE(size, 24 + 16 * i);
    const padded = Buffer.alloc(Math.ceil(size / 4) * 4);
    table.copy(padded);
    parts.push(padded);
    at += padded.length;
  }
  return Buffer.concat(parts);
}

const template = await readFile(resolve(dist, "index.html"), "utf8");
const site = JSON.parse(await readFile(resolve(dist, "data", "site.json"), "utf8"));
const mark = (await readFile(resolve(web, "public", "favicon.svg"), "utf8")).replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "");
const fontDir = await mkdtemp(join(tmpdir(), "spillover-fonts-"));

const vite = await createServer({ root: web, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const { sitePages } = await vite.ssrLoadModule("/src/lib/pages.ts");
  const { FACES, face, pageHtml, shareSvg } = await vite.ssrLoadModule("/src/lib/prerender.ts");
  const { reminderFiles } = await vite.ssrLoadModule("/src/lib/remind.ts");
  const { color } = await vite.ssrLoadModule("/src/design/tokens.ts");

  const put = async (path, data) => {
    const file = resolve(dist, path);
    if (!file.startsWith(dist)) throw new Error(`${path} is outside the site`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  };
  const draw = (page) => png(shareSvg(page, color.dark, mark));

  const { previewSvg, storySvg } = await vite.ssrLoadModule("/src/lib/cards.ts");
  const { hasEventDays, momentOf, storyPath } = await vite.ssrLoadModule("/src/lib/moments.ts");
  const fontFiles = await Promise.all(
    Object.keys(FACES).map(async (w) => {
      const file = join(fontDir, `geist-${w}.ttf`);
      await writeFile(file, woffToTtf(await readFile(resolve(web, `node_modules/@fontsource/geist/files/geist-latin-${w}-normal.woff`))));
      return file;
    }),
  );
  // One font at a time, so a weight that did not load cannot be stood in for by another.
  for (const [i, w] of Object.keys(FACES).entries()) {
    const probe = `<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"><text y="50" ${face(w)}>Aa</text></svg>`;
    if (!new Resvg(probe, { font: { fontFiles: [fontFiles[i]], loadSystemFonts: false, defaultFontFamily: "none" } }).getBBox()) throw new Error(`the share-image font did not load at weight ${w}`);
  }
  const font = { fontFiles, loadSystemFonts: false, defaultFontFamily: "Geist" };
  const png = (svg) => new Resvg(svg, { font }).render().asPng();
  const widths = new Map();
  /** Measured once at 100 px with the font the picture uses. */
  const measure = (text, size, weight) => {
    const key = `${weight} ${text}`;
    if (!widths.has(key)) {
      const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      const box = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><text y="100" ${face(weight)} font-size="100">${safe}</text></svg>`, { font }).getBBox();
      widths.set(key, box ? box.x + box.width : 0);
    }
    return (widths.get(key) * size) / 100;
  };

  // A claim's link shows its own basin; every other page gets the plain preview.
  const previews = new Map(site.claims.map((c) => [`share/${c.claim.id}.png`, c]));
  const address = siteUrl.replace(/^https?:\/\/|\/$/g, "");
  let stories = 0;
  for (const c of site.claims)
    for (const day of hasEventDays(c) ? [false, true] : [false])
      for (const no of [false, true]) {
        const moment = momentOf(c, day, no);
        if (!moment) continue;
        await put(storyPath(c.claim.id, day, no), png(storySvg(moment, address, measure)));
        stories++;
      }

  const pages = sitePages(site);
  const images = new Set();
  for (const page of pages) {
    await put(page.path ? `${page.path}/index.html` : "index.html", pageHtml(template, page, siteUrl));
    if (page.image && !images.has(page.image)) {
      images.add(page.image);
      const claim = previews.get(page.image);
      await put(page.image, claim ? png(previewSvg(claim, color.dark, mark, measure)) : draw(page));
    }
  }
  await put("share/spillover.png", draw(pages[0]));
  for (const f of reminderFiles(site, siteUrl)) await put(f.path, f.body);
  // Any address without a file of its own gets the app, which finds the page or says it is missing.
  await put("404.html", template.replace("</head>", '  <meta name="robots" content="noindex" />\n  </head>'));
  console.log(`prerendered ${pages.length} pages and ${images.size + 1} share images, ${stories} story cards`);
} finally {
  await vite.close();
  await rm(fontDir, { recursive: true, force: true });
}
