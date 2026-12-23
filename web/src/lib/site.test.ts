import { describe, expect, it } from "vitest";
import { asset, fromOldLink, pageUrl } from "./site";

describe("site addresses", () => {
  it("builds file and page addresses from the site's base", () => {
    expect(asset("icons/x.png")).toBe("/icons/x.png");
    expect(asset("/icons/x.png")).toBe("/icons/x.png");
    expect(pageUrl("claims/clm_a_v1")).toBe(`${window.location.origin}/claims/clm_a_v1`);
  });

  it("turns an old # link into its real address and leaves other hashes alone", () => {
    expect(fromOldLink("#/claims/clm_a_v1")).toBe("/claims/clm_a_v1");
    expect(fromOldLink("#/submit?counter=clm_a_v1")).toBe("/submit?counter=clm_a_v1");
    expect(fromOldLink("#/")).toBe("/");
    expect(fromOldLink("#//evil.example/x")).toBe("/evil.example/x");
    expect(fromOldLink("#main")).toBeNull();
    expect(fromOldLink("")).toBeNull();
  });
});
