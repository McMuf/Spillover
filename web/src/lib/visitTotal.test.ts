import { describe, expect, it, vi } from "vitest";
import { visitTotal } from "./visitTotal";

const reply = (status: number, body: unknown) => vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

describe("the visit total", () => {
  it("is GoatCounter's count of visits, from the site's own counter", async () => {
    const get = reply(200, { count: "1,234", count_unique: "1,234" });
    expect(await visitTotal("mysite", get)).toBe("1,234");
    expect(get.mock.calls[0]![0]).toBe("https://mysite.goatcounter.com/counter/visit.json?start=2026-12-23");
  });
  it("is 0 before the first visit", async () => {
    expect(await visitTotal("mysite", reply(404, { count: "0" }))).toBe("0");
  });
  it.each([
    ["the public count is switched off", 403, {}],
    ["GoatCounter is down", 502, { count: "5" }],
    ["the reply is not a number", 200, { count: "<b>9</b>" }],
    ["the reply has no count", 200, {}],
  ])("is missing when %s", async (_why, status, body) => {
    expect(await visitTotal("mysite", reply(status, body))).toBeNull();
  });
  it("is missing, and stops nothing, when GoatCounter cannot be reached", async () => {
    expect(await visitTotal("mysite", () => Promise.reject(new Error("offline")))).toBeNull();
  });
  it("asks nobody when counting is off", async () => {
    const get = reply(200, { count: "5" });
    expect(await visitTotal("", get)).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
