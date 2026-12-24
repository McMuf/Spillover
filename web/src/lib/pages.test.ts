import { describe, expect, it } from "vitest";
import { makeClaim, makeSite } from "../test-utils";
import { claimMeta, sitePages, titleFor } from "./pages";

describe("page titles and descriptions", () => {
  it("gives every page a different address and a filled-in title and description", () => {
    const pages = sitePages(makeSite());
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
    for (const p of pages) {
      expect(p.title.length).toBeGreaterThan(3);
      expect(p.description.length).toBeGreaterThan(10);
      expect(p.path).toMatch(/^[A-Za-z0-9._/-]*$/);
    }
  });

  it("says a claim is being tested, never states it as a fact", () => {
    const meta = claimMeta({ ...makeClaim(), status: "Proposed" }, []);
    expect(meta.title).toMatch(/^Testing: /);
    expect(meta.description).toContain("no result yet");
  });

  it("gives each of a claim's cards an address with its own picture", () => {
    const pages = sitePages(makeSite());
    const image = (path: string) => pages.find((p) => p.path === path)?.image;
    expect(image("claims/clm_demo_v1")).toBe("share/clm_demo_v1-past.jpg");
    expect(image("claims/clm_demo_v1/past")).toBe("share/clm_demo_v1-past.jpg");
    expect(image("claims/clm_demo_v1/score")).toBe("share/clm_demo_v1-score.jpg");
    expect(pages.find((p) => p.path === "claims/clm_demo_v1/score")?.hidden).toBe(true);
  });

  it("finds a page's title with or without a trailing slash", () => {
    const site = makeSite();
    expect(titleFor(site, "/method")).toBe("How it works | Spillover");
    expect(titleFor(site, "/method/")).toBe("How it works | Spillover");
    expect(titleFor(site, "/no-such-page")).toBe("Spillover");
  });
});
