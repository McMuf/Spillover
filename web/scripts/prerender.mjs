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
const fontFiles = await Promise.all(
  [400, 600].map(async (w) => {
    const file = join(fontDir, `geist-${w}.ttf`);
    await writeFile(file, woffToTtf(await readFile(resolve(web, `node_modules/@fontsource/geist/files/geist-latin-${w}-normal.woff`))));
    return file;
  }),
);
const font = { fontFiles, loadSystemFonts: false, defaultFontFamily: "Geist" };
// Without a usable font the images would be drawn with no words on them, so stop the build instead.
const probe = '<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"><text y="50" font-family="Geist">Aa</text></svg>';
if (!new Resvg(probe, { font }).getBBox()) throw new Error("the share-image font did not load");

const vite = await createServer({ root: web, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const { sitePages } = await vite.ssrLoadModule("/src/lib/pages.ts");
  const { pageHtml, shareSvg } = await vite.ssrLoadModule("/src/lib/prerender.ts");
  const { reminderFiles } = await vite.ssrLoadModule("/src/lib/remind.ts");
  const { color } = await vite.ssrLoadModule("/src/design/tokens.ts");

  const put = async (path, data) => {
    const file = resolve(dist, path);
    if (!file.startsWith(dist)) throw new Error(`${path} is outside the site`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  };
  const draw = (page) => new Resvg(shareSvg(page, color.dark, mark), { font }).render().asPng();

  const pages = sitePages(site);
  const images = new Set();
  for (const page of pages) {
    await put(page.path ? `${page.path}/index.html` : "index.html", pageHtml(template, page, siteUrl));
    if (page.image && !images.has(page.image)) {
      images.add(page.image);
      await put(page.image, draw(page));
    }
  }
  await put("share/spillover.png", draw(pages[0]));
  for (const f of reminderFiles(site, siteUrl)) await put(f.path, f.body);
  // Any address without a file of its own gets the app, which finds the page or says it is missing.
  await put("404.html", template.replace("</head>", '  <meta name="robots" content="noindex" />\n  </head>'));
  console.log(`prerendered ${pages.length} pages and ${images.size + 1} share images`);
} finally {
  await vite.close();
  await rm(fontDir, { recursive: true, force: true });
}
