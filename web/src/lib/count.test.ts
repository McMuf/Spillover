import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countLookup, countView, countVisit, isCounted, setCounted } from "./count";

const sent: URL[] = [];
const names = () => sent.map((u) => u.searchParams.get("p"));
const on = (d: string) => new Date(`${d}T12:00:00`);

describe("visit counts", () => {
  beforeEach(() => {
    sent.length = 0;
    window.localStorage.clear();
    vi.stubGlobal(
      "Image",
      class {
        set src(v: string) {
          sent.push(new URL(v));
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends only a page's path and title, to the site's own counter", () => {
    countView("/after/fed/sp500", "A title", "mysite");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.origin + sent[0]!.pathname).toBe("https://mysite.goatcounter.com/count");
    expect([...sent[0]!.searchParams.keys()].sort()).toEqual(["p", "rnd", "t"]);
  });

  it("counts a visit without saying which page it was", () => {
    countVisit("mysite");
    countVisit("");
    expect(sent).toHaveLength(1);
    expect([...sent[0]!.searchParams.keys()].sort()).toEqual(["e", "p", "rnd"]);
    expect(names()).toEqual(["visit"]);
  });

  it("counts a first lookup once, then one new lookup on a later day", () => {
    const go = (market: string, d: string) => countLookup({ report: "fed", market }, on(d), "mysite");
    go("sp500", "2026-12-23");
    go("sp500", "2026-12-23");
    go("dollar", "2026-12-23"); // a second one, but the same day
    expect(names()).toEqual(["first-lookup"]);
    go("dollar", "2026-12-25"); // a later day, but nothing new
    expect(names()).toEqual(["first-lookup"]);
    go("yen", "2026-12-25");
    go("nasdaq", "2026-12-30");
    expect(names()).toEqual(["first-lookup", "new-lookup-on-a-later-day"]);
    expect(sent.map((u) => u.href).join()).not.toMatch(/yen|sp500|2026/); // the events say nothing else
  });

  it("sends and stores nothing when it is off, and nothing for robots", () => {
    countView("/", "Home", "");
    countLookup({ report: "fed", market: "sp500" }, on("2026-12-23"), "");
    expect(sent).toEqual([]);
    expect(window.localStorage.length).toBe(0);
    vi.stubGlobal("navigator", { webdriver: true });
    countView("/", "Home", "mysite");
    expect(sent).toEqual([]);
  });

  it("sends and stores nothing for someone who asked not to be counted, until they allow it again", () => {
    setCounted(false);
    countVisit("mysite");
    countView("/", "Home", "mysite");
    countLookup({ report: "fed", market: "sp500" }, on("2026-12-23"), "mysite");
    expect(sent).toEqual([]);
    expect(window.localStorage.length).toBe(1);
    setCounted(true);
    expect(isCounted()).toBe(true);
    countVisit("mysite");
    expect(names()).toEqual(["visit"]);
  });

  it("counts no lookups when the browser blocks storage", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    });
    countLookup({ report: "fed", market: "sp500" }, on("2026-12-23"), "mysite");
    expect(sent).toEqual([]);
  });
});
