import { describe, expect, it, vi } from "vitest";
import { hear, settle } from "./hunch";
import { draftCode, readHunch, snagCode, suggest } from "./hunchClient";

const TEXT = "the dollar rises after the fed";
const HEARD = { news: "jobs", market: "yen", side: "up", wait: "none", once: false, outcome: false, versus: false };
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("reading a hunch", () => {
  it("uses the AI's labels when it answers", async () => {
    const get = answers({ heard: HEARD });
    expect(await readHunch(`  ${TEXT}\n`, "https://h.dev", get)).toMatchObject({ by: "ai", reading: { draft: { news: "jobs", market: "yen" } } });
    expect(JSON.parse(String(get.mock.calls[0]![1]!.body))).toEqual({ hunch: TEXT });
  });
  it("falls back to the fixed rules when it is off, down, full or talking nonsense", async () => {
    const want = { by: "rules", reading: settle(hear(TEXT)) };
    const down = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError("offline")));
    for (const get of [down, answers({ error: "full" }, 503), answers({ heard: { ...HEARD, news: "moon" } }), answers({})]) expect(await readHunch(TEXT, "https://h.dev", get)).toEqual(want);
    const never = answers({});
    expect(await readHunch(TEXT, "", never)).toEqual(want);
    expect(never).not.toHaveBeenCalled();
  });
});

describe("suggesting an idea", () => {
  const config = { url: "https://p.dev", key: "sb_publishable_x", providers: [] };
  it("sends codes from our lists and never the words", async () => {
    const r = settle(hear("bitcoin goes up after the fed"));
    expect(draftCode(r.draft!)).toBe("fed|sp500|up|1|own");
    expect(snagCode(r)).toBe("fed|crypto|up|crypto");
    const get = answers(null);
    await suggest({ kind: "idea", what: draftCode(r.draft!), versions: 2, falsifier: null }, config, get);
    expect(get.mock.calls[0]![0]).toBe("https://p.dev/rest/v1/rpc/suggest");
    expect(String(get.mock.calls[0]![1]!.body)).not.toContain("bitcoin");
  });
  it("says so when it did not save", async () => {
    await expect(suggest({ kind: "idea", what: "a|b|c", versions: 1, falsifier: null }, config, answers({}, 400))).rejects.toThrow();
    await expect(suggest({ kind: "idea", what: "a|b|c", versions: 1, falsifier: null }, null)).rejects.toThrow();
  });
});
