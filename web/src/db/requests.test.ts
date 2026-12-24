// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testDb, type TestDb } from "./testDb";

let t: TestDb;
beforeEach(async () => {
  t = await testDb();
});
afterEach(() => t.db.close());
const suggest = (what: string, kind = "idea", versions = 1, falsifier: string | null = null) => t.as("anon", null, "select public.suggest($1, $2, $3, $4)", [kind, what, versions, falsifier]);

describe("suggesting an idea", () => {
  it("needs no account, and counts the same idea together", async () => {
    await suggest("fed|nasdaq|up|4|own", "idea", 3);
    await suggest("fed|nasdaq|up|4|own", "idea", 1);
    await suggest("company|none|stock|up", "cannot");
    const rows = await t.as<{ what: string; asked: string; fewest_versions: number }>("service_role", null, "select * from public.request_counts");
    expect(rows.map((r) => [r.what, Number(r.asked), r.fewest_versions])).toEqual([["fed|nasdaq|up|4|own", 2, 1], ["company|none|stock|up", 1, 1]]);
  });
  it("keeps a rewritten line, and drops an empty one", async () => {
    await suggest("fed|nasdaq|up|4|own", "idea", 1, "It never happens.");
    await suggest("fed|nasdaq|up|4|own", "idea", 1, "  ");
    expect((await t.as<{ falsifier: string | null }>("service_role", null, "select falsifier from public.requests order by id")).map((r) => r.falsifier)).toEqual(["It never happens.", null]);
  });
  it.each([
    ["words of their own", "<b>hello there</b>", "idea", 1, null],
    ["an unknown kind", "fed|nasdaq|up|4|own", "spam", 1, null],
    ["no versions", "fed|nasdaq|up|4|own", "idea", 0, null],
    ["a very long line", "fed|nasdaq|up|4|own", "idea", 1, "x".repeat(401)],
  ])("refuses %s", async (_why, what, kind, versions, falsifier) => {
    await expect(suggest(what, kind, versions, falsifier)).rejects.toThrow(/check constraint/);
  });
  it("stops a flood", async () => {
    await t.db.exec("insert into public.requests (kind, what, versions) select 'idea', 'fed|sp500|up|1|own', 1 from generate_series(1, 300)");
    await expect(suggest("fed|nasdaq|up|4|own")).rejects.toThrow(/Try again tomorrow/);
  });
  it.each(["select * from public.requests", "select * from public.request_counts", "insert into public.requests (kind, what, versions) values ('idea', 'a|b|c', 1)", "delete from public.requests"])("lets no visitor run: %s", async (sql) => {
    const ann = await t.person("ann@example.com");
    await expect(t.as("anon", null, sql)).rejects.toThrow(/permission denied/);
    await expect(t.as("authenticated", ann, sql)).rejects.toThrow(/permission denied/);
  });
});
