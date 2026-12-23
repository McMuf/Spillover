// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testDb, type TestDb } from "./testDb";

const FED = "clm_fomc_abs_move_spx_v2";
const JOBS = "clm_jobs_abs_move_spx_v2";
interface Pick {
  id: number;
  claim_id: string;
  side: string;
  picked_at: Date;
  ended_at: Date | null;
}
let t: TestDb;
let ann: string;
let bob: string;
beforeEach(async () => {
  t = await testDb();
  ann = await t.person("ann@example.com");
  bob = await t.person("bob@example.com");
});
afterEach(() => t.db.close());

const pick = (who: string | null, claim: string, side: string) => t.as<Pick>("authenticated", who, "select * from public.pick($1, $2)", [claim, side]);
const mine = (who: string) => t.as<Pick>("authenticated", who, "select * from public.picks order by id");
const days = () => t.as<{ day: Date; picks: number; fingerprint: string; unmatched: number }>("service_role", null, "select * from public.close_days()");
/** Move everything into the past, as if days had gone by. */
const later = (by: string) => t.db.exec(`update public.picks set picked_at = picked_at - interval '${by}', ended_at = ended_at - interval '${by}'`);

describe("picking a side", () => {
  it("keeps the old pick when someone switches, and starts a new one", async () => {
    await pick(ann, FED, "yes");
    await pick(ann, FED, "no");
    const rows = await mine(ann);
    expect(rows.map((r) => [r.side, r.ended_at !== null])).toEqual([["yes", true], ["no", false]]);
    expect(rows[1]!.picked_at).toEqual(rows[0]!.ended_at);
  });
  it("changes nothing when the same side is tapped twice", async () => {
    const [first] = await pick(ann, FED, "yes");
    const [again] = await pick(ann, FED, "yes");
    expect(again).toEqual(first);
    expect(await mine(ann)).toHaveLength(1);
  });
  it("takes the time from the database, not the browser", async () => {
    const before = (await t.db.query<{ now: Date }>("select now()")).rows[0]!.now;
    const [made] = await pick(ann, FED, "yes");
    expect(made!.picked_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
    await expect(t.as("authenticated", ann, "insert into public.picks (user_id, claim_id, side, picked_at) values ($1, $2, 'yes', '2020-01-01')", [ann, JOBS])).rejects.toThrow(/permission denied/);
  });
  it("keeps the row after someone stops", async () => {
    await pick(ann, FED, "yes");
    await t.as("authenticated", ann, "select public.stop_pick($1)", [FED]);
    expect((await mine(ann))[0]!.ended_at).not.toBeNull();
  });
  it("needs a sign-in, a real side and a claim's address", async () => {
    await expect(pick(null, FED, "yes")).rejects.toThrow(/Sign in first/);
    await expect(pick(ann, FED, "maybe")).rejects.toThrow(/check constraint/);
    await expect(pick(ann, "<script>", "yes")).rejects.toThrow(/check constraint/);
    await expect(t.as("anon", null, "select public.pick($1, 'yes')", [FED])).rejects.toThrow(/permission denied/);
  });
  it("stops a flood", async () => {
    for (let i = 0; i < 50; i++) await pick(ann, FED, i % 2 ? "no" : "yes");
    await expect(pick(ann, FED, "yes")).rejects.toThrow(/Try again tomorrow/);
    await pick(bob, FED, "yes");
  });
});

describe("who can see and change what", () => {
  beforeEach(async () => {
    await pick(ann, FED, "yes");
    await pick(bob, FED, "no");
  });
  it("shows people only their own rows", async () => {
    expect((await mine(ann)).map((r) => r.side)).toEqual(["yes"]);
    expect(await t.as("authenticated", ann, "select id from public.profiles")).toEqual([{ id: ann }]);
    expect(await t.as("authenticated", ann, "select * from public.picks where user_id = $1", [bob])).toEqual([]);
  });
  it.each([
    ["change a pick", "update public.picks set side = 'no'"],
    ["backdate a pick", "update public.picks set picked_at = '2020-01-01'"],
    ["delete picks", "delete from public.picks"],
    ["change a profile", "update public.profiles set salt = gen_random_uuid()"],
    ["read the day lists", "select * from public.daily_digests"],
    ["close a day", "select * from public.close_days()"],
    ["read the hashes", "select * from public.pick_leaves()"],
    ["read sign-in details", "select * from auth.users"],
  ])("lets no visitor %s", async (_what, sql) => {
    await expect(t.as("authenticated", ann, sql)).rejects.toThrow(/permission denied/);
    await expect(t.as("anon", null, sql)).rejects.toThrow(/permission denied/);
  });
  it("shows a signed-out visitor no rows at all", async () => {
    await expect(t.as("anon", null, "select * from public.picks")).rejects.toThrow(/permission denied/);
    await expect(t.as("anon", null, "select * from public.profiles")).rejects.toThrow(/permission denied/);
  });
  it("has row-level security on every table", async () => {
    const off = await t.db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(off.rows).toEqual([]);
  });
  it("lets the daily job read but not rewrite picks", async () => {
    expect(await t.as("service_role", null, "select id from public.picks")).toHaveLength(2);
    await expect(t.as("service_role", null, "update public.picks set side = 'yes'")).rejects.toThrow(/permission denied/);
  });
  it("deletes one account completely and leaves the other alone", async () => {
    await t.as("authenticated", ann, "select public.delete_me()");
    expect((await t.db.query("select email from auth.users")).rows).toEqual([{ email: "bob@example.com" }]);
    expect((await t.db.query("select user_id from public.picks")).rows).toEqual([{ user_id: bob }]);
    // Their sign-in token still works for a little while. It must not bring the account back.
    await expect(pick(ann, FED, "yes")).rejects.toThrow(/foreign key/);
  });
});

describe("how many are on each side", () => {
  it("stays hidden below five people, and counts only open picks", async () => {
    const people = [ann, bob, ...(await Promise.all(["c", "d", "e"].map((n) => t.person(`${n}@example.com`))))];
    for (const [i, p] of people.entries()) {
      expect(await t.as("anon", null, "select * from public.side_counts()")).toEqual([]);
      await pick(p, FED, i < 2 ? "no" : "yes");
    }
    expect(await t.as("anon", null, "select * from public.side_counts()")).toEqual([{ claim_id: FED, yes: 3, no: 2 }]);
    await t.as("authenticated", ann, "select public.stop_pick($1)", [FED]);
    expect(await t.as("anon", null, "select * from public.side_counts()")).toEqual([]);
  });
});

describe("the daily fingerprint", () => {
  beforeEach(async () => {
    await pick(ann, FED, "yes");
    await pick(ann, FED, "no");
    await pick(bob, JOBS, "yes");
  });
  it("waits for the day to end, then never changes", async () => {
    expect(await days()).toEqual([]);
    await later("2 days");
    const [first] = await days();
    expect(first).toMatchObject({ picks: 3, unmatched: 0 });
    expect(first!.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    await pick(bob, FED, "yes");
    expect(await days()).toEqual([first]);
  });
  it("notices a pick that was changed or slipped in afterwards", async () => {
    await later("2 days");
    await days();
    await t.db.exec(`update public.picks set side = 'no' where user_id = '${bob}'`);
    expect((await days())[0]!.unmatched).toBe(1);
    await t.db.exec(`update public.picks set side = 'yes' where user_id = '${bob}'`);
    expect((await days())[0]!.unmatched).toBe(0);
    await t.db.exec(`insert into public.picks (user_id, claim_id, side, picked_at) select user_id, '${FED}', 'no', picked_at from public.picks where user_id = '${bob}'`);
    expect((await days())[0]!.unmatched).toBe(1);
  });
  it("still stands after someone deletes their account", async () => {
    await later("2 days");
    const before = await days();
    await t.as("authenticated", ann, "select public.delete_me()");
    expect(await days()).toEqual(before);
  });
});
