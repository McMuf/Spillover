import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { markSvg } from "./mark";

it("draws the browser-tab icon the page asks for", () => {
  expect(readFileSync(resolve(process.cwd(), "public/favicon.svg"), "utf8").trim()).toBe(markSvg());
  expect(readFileSync(resolve(process.cwd(), "index.html"), "utf8")).toContain('href="/favicon.svg"');
});
