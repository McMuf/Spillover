// Runs after `vite build`: writes one HTML file per page, so every address works on a static host and
// has its own title, description and share image. The words come from src/lib/pages.ts.
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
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
  const draw = (page) => png(shareSvg(page, color.dark));

  const { cardImage, cardsOf, cardSvg, TALL, tallImage, tallSvg } = await vite.ssrLoadModule("/src/lib/cards.ts");
  const { ART, eventArt } = await vite.ssrLoadModule("/src/lib/art.ts");
  const { eventSoon, momentOf } = await vite.ssrLoadModule("/src/lib/moments.ts");
  const fontFiles = await Promise.all(
    Object.keys(FACES).map(async (f) => {
      const from = f === "serif" ? "newsreader/files/newsreader-latin-400-normal.woff" : `geist/files/geist-latin-${f}-normal.woff`;
      const file = join(fontDir, `${f}.ttf`);
      await writeFile(file, woffToTtf(await readFile(resolve(web, "node_modules/@fontsource", from))));
      return file;
    }),
  );
  // One font at a time, so one that did not load cannot be stood in for by another.
  for (const [i, f] of Object.keys(FACES).entries()) {
    const probe = `<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"><text y="50" ${face(f)}>Aa</text></svg>`;
    if (!new Resvg(probe, { font: { fontFiles: [fontFiles[i]], loadSystemFonts: false, defaultFontFamily: "none" } }).getBBox()) throw new Error(`the font ${f} for the share images did not load`);
  }
  const font = { fontFiles, loadSystemFonts: false, defaultFontFamily: "Geist" };
  const png = (svg) => new Resvg(svg, { font }).render().asPng();
  // Cards carry a print, and messaging apps skip pictures much over half a megabyte, so they are JPEG.
  const jpg = (svg) => {
    const { width, height, pixels } = new Resvg(svg, { font }).render();
    return jpeg.encode({ width, height, data: pixels }, 88).data;
  };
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

  const address = siteUrl.replace(/^https?:\/\/|\/$/g, "");
  let tall = 0;
  const pages = sitePages(site);
  // Each picture's address ends with a mark of what is in it, so apps that keep a copy fetch a changed one.
  const images = new Map();
  const mark = (data) => createHash("sha256").update(data).digest("hex").slice(0, 10);
  const prints = new Map();
  for (const c of site.claims) {
    const art = eventArt(c.claim.event_type);
    if (!prints.has(art)) prints.set(art, `data:image/jpeg;base64,${(await readFile(resolve(web, `src/assets/art/card/${art}.jpg`))).toString("base64")}`);
    for (const kind of cardsOf(c, site.previews)) {
      const image = jpg(cardSvg(c, kind, site.previews, ART[art], prints.get(art), measure));
      await put(cardImage(c.claim.id, kind), image);
      images.set(cardImage(c.claim.id, kind), mark(image));
      // The tall ones: for each side someone can take, and for an event day when one is near.
      const scored = kind === "score" && momentOf(c);
      for (const shape of Object.keys(TALL))
        for (const day of scored && eventSoon(c) ? [false, true] : [false])
          for (const no of scored ? [false, true] : [false]) {
            const card = { kind, shape, day, no };
            await put(tallImage(c.claim.id, card), jpg(tallSvg(c, card, momentOf(c, day, no), site.previews, ART[art], prints.get(art), address, measure)));
            tall++;
          }
    }
  }
  for (const page of pages) {
    if (page.image && !images.has(page.image)) {
      const image = draw(page);
      await put(page.image, image);
      images.set(page.image, mark(image));
    }
    const image = page.image && `${page.image}?v=${images.get(page.image)}`;
    await put(page.path ? `${page.path}/index.html` : "index.html", pageHtml(template, { ...page, image }, siteUrl));
  }
  await put("share/spillover.png", draw(pages[0]));
  for (const f of reminderFiles(site, siteUrl)) await put(f.path, f.body);
  // Any address without a file of its own gets the app, which finds the page or says it is missing.
  await put("404.html", template.replace("</head>", '  <meta name="robots" content="noindex" />\n  </head>'));
  console.log(`prerendered ${pages.length} pages and ${images.size + 1} share images, ${tall} tall cards`);
} finally {
  await vite.close();
  await rm(fontDir, { recursive: true, force: true });
}
