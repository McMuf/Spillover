import { describe, expect, it, vi } from "vitest";
import { picksConfig, sideCounts } from "./picksConfig";

const good = { SUPABASE_URL: "https://abc.supabase.co/", SUPABASE_KEY: "sb_publishable_abcdefghijkl", SIGN_IN: "GitHub, google" };
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=/g, "")}.c2lnbmF0dXJl`;

describe("the sign-in settings", () => {
  it("are read into an address, a key and the ways to sign in", () => {
    expect(picksConfig(good)).toEqual({ config: { url: "https://abc.supabase.co", key: good.SUPABASE_KEY, providers: ["google", "github"] }, problem: null });
    expect(picksConfig({ ...good, SUPABASE_KEY: jwt("anon") }).config).not.toBeNull();
  });
  it("are simply off when nothing is set", () => {
    expect(picksConfig({})).toEqual({ config: null, problem: null });
    expect(picksConfig({ SUPABASE_URL: "", SUPABASE_KEY: "", SIGN_IN: "" }).problem).toBeNull();
  });
  it.each([`sb_secret_${"a".repeat(30)}`, jwt("service_role")])("never publish a key that opens everything", (key) => {
    const { config, problem } = picksConfig({ ...good, SUPABASE_KEY: key });
    expect(config).toBeNull();
    expect(problem).toMatch(/secret key/);
    expect(problem).not.toContain(key);
  });
  it.each([
    [{ SUPABASE_URL: "http://abc.supabase.co" }, /SUPABASE_URL/],
    [{ SUPABASE_URL: "https://abc.supabase.co; script-src *" }, /SUPABASE_URL/],
    [{ SUPABASE_KEY: "" }, /SUPABASE_KEY/],
    [{ SIGN_IN: "myspace" }, /SIGN_IN/],
  ])("stay off, with a reason, when one is wrong: %o", (wrong, reason) => {
    const { config, problem } = picksConfig({ ...good, ...wrong });
    expect(config).toBeNull();
    expect(problem).toMatch(reason);
  });
});

describe("the counts for each side", () => {
  const config = picksConfig(good).config!;
  const reply = (status: number, body: unknown) => vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
  it("come from the database's public total", async () => {
    const get = reply(200, [{ claim_id: "clm_a_v1", yes: 4, no: 2 }]);
    expect(await sideCounts(config, get)).toEqual({ clm_a_v1: { yes: 4, no: 2 } });
    expect(get.mock.calls[0]![0]).toBe("https://abc.supabase.co/rest/v1/rpc/side_counts");
  });
  it("are left out when the database is down or answers nonsense, and nothing stops", async () => {
    expect(await sideCounts(config, () => Promise.reject(new Error("offline")))).toEqual({});
    expect(await sideCounts(config, reply(503, {}))).toEqual({});
    expect(await sideCounts(config, reply(200, [{ claim_id: "x", yes: "<b>", no: 1 }, null]))).toEqual({});
  });
  it("ask nobody when sign-in is off", async () => {
    const get = reply(200, []);
    expect(await sideCounts(null, get)).toEqual({});
    expect(get).not.toHaveBeenCalled();
  });
});
