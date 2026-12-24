import { describe, expect, it, vi } from "vitest";
import { askModel, handle, unwrap, type Env, type Labeler } from "../../../server/worker";
import type { Heard } from "./hunch";
import { hunchServer } from "./hunchServer";

const SITE = "https://mcmuf.github.io";
const HEARD: Heard = { news: "fed", market: "sp500", side: "up", wait: "none", once: false, outcome: false, versus: false };

function setUp(answer: () => Promise<unknown> = async () => HEARD, over: Partial<Env> = {}) {
  const kept = new Map<string, string>();
  const env: Env = {
    AI: { run: async () => null },
    SAVED: { get: async (k) => kept.get(k) ?? null, put: async (k, v) => void kept.set(k, v) },
    VISITORS: { limit: async () => ({ success: true }) },
    MODEL: "m",
    SITES: `${SITE} http://localhost:5173`,
    DAILY_LIMIT: "2",
    ...over,
  };
  const label = vi.fn(answer);
  const labeler: Labeler = { name: "test", label };
  const ask = (hunch: unknown, init: RequestInit = {}) =>
    handle(new Request("https://hunch.example/interpret", { method: "POST", headers: { Origin: SITE, "CF-Connecting-IP": "203.0.113.7" }, body: JSON.stringify({ hunch }), ...init }), env, labeler);
  return { ask, label, kept };
}

describe("the server that reads hunches", () => {
  it("answers our own site with labels and nothing else", async () => {
    const { ask } = setUp(async () => ({ ...HEARD, advice: "buy" }));
    const res = await ask("stocks rise after the fed");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    expect(await res.json()).toEqual({ heard: HEARD });
  });

  it("turns away other sites, other addresses, other methods and empty or huge questions", async () => {
    const { ask, label } = setUp();
    const other = await ask("stocks rise after the fed", { headers: { Origin: "https://evil.example" } });
    expect([other.status, other.headers.get("Access-Control-Allow-Origin")]).toEqual([403, null]);
    expect((await ask("x", { method: "GET", body: undefined })).status).toBe(405);
    expect((await ask("x", { method: "OPTIONS", body: undefined })).status).toBe(204);
    expect((await ask(" a ")).status).toBe(400);
    expect((await ask("x".repeat(5000))).status).toBe(400);
    expect((await ask("", { body: "not json" })).status).toBe(400);
    expect(label).not.toHaveBeenCalled();
  });

  it("asks the AI once for the same words, and keeps neither the words nor who asked", async () => {
    const { ask, label, kept } = setUp();
    await ask("Stocks rise after the Fed");
    await ask("stocks  rise after the fed");
    expect(label).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...kept])).not.toMatch(/rise|203\.0\.113/i);
  });

  it("stops at the daily limit, and when one visitor sends too many", async () => {
    const { ask, label } = setUp();
    expect([(await ask("one hunch")).status, (await ask("two hunch")).status, (await ask("three hunch")).status]).toEqual([200, 200, 503]);
    expect(label).toHaveBeenCalledTimes(2);
    expect((await setUp(undefined, { VISITORS: { limit: async () => ({ success: false }) } }).ask("one hunch")).status).toBe(429);
  });

  it("passes on nothing that is off our lists, and says nothing about why", async () => {
    for (const bad of [async () => ({ ...HEARD, market: "TSLA" }), async () => "sorry", async () => Promise.reject(new Error("stocks rise"))]) {
      const res = await setUp(bad).ask("stocks rise after the fed");
      expect(res.status).toBe(502);
      expect(await res.text()).not.toContain("stocks rise");
    }
  });

  it("finds the answer wherever a model puts it, and sends the words as data", () => {
    const text = JSON.stringify(HEARD);
    for (const out of [{ response: HEARD }, { response: text }, { response: `Here you go:\n${text}` }, { choices: [{ message: { content: text } }] }]) expect(unwrap(out)).toEqual(HEARD);
    expect(unwrap({ response: "no" })).toBeNull();
    expect(askModel('x" }').messages[1]!.content).toBe('Hunch: "x\\" }"');
  });
});

describe("the reader's address", () => {
  it("is a plain https address, or left out", () => {
    expect(hunchServer(" https://hunch.someone.workers.dev/ ")).toBe("https://hunch.someone.workers.dev");
    expect(hunchServer(undefined)).toBe("");
    for (const bad of ["http://a.dev", "hunch", "https://a.dev/x", "https://a.dev; script-src *"]) expect(hunchServer(bad)).toBeNull();
  });
});
