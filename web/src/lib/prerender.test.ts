import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PageMeta } from "./pages";
import { pageHtml, shareSvg, wrap } from "./prerender";

const template = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const page: PageMeta = {
  path: "claims/clm_a_v1",
  title: 'S&P "500" <b> | Spillover',
  description: "It cost $& and $1",
  heading: "Heading",
  answer: "Answer <script>",
  image: "share/clm_a_v1.png",
};
const SITE = "https://owner.github.io/Spillover/";

describe("page files", () => {
  it("writes the page's own title, description, address and image, safely escaped", () => {
    const html = pageHtml(template, page, SITE);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.title).toBe(page.title);
    expect(doc.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(doc.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(page.description);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE}claims/clm_a_v1/`);
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe(`${SITE}share/clm_a_v1.png`);
    expect(doc.querySelector("#root h1")?.textContent).toBe("Heading");
    expect(doc.querySelector("#root script")).toBeNull();
  });

  it("keeps framed pages out of search engines", () => {
    const html = pageHtml(template, { ...page, hidden: true }, SITE);
    expect(html).toContain("noindex");
    expect(html).not.toContain("canonical");
  });

  it("wraps long text and marks what was cut", () => {
    expect(wrap("one two three", 7, 3)).toEqual(["one two", "three"]);
    expect(wrap("one two three four", 7, 1)).toEqual(["one two…"]);
  });

  it("draws a share image that is valid SVG", () => {
    const colors = { backdrop: "#000", bg: "#111", line: "#222", fg: "#fff", muted: "#aaa", accent: "#cf4" };
    const doc = new DOMParser().parseFromString(shareSvg(page, colors, ""), "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.documentElement.textContent).toContain("Answer <script>");
  });
});
