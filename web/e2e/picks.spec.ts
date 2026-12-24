import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { testDb, type TestDb } from "../src/db/testDb";

/**
 * Sign-in and picks from end to end, against the real database rules (db/migrations) in a Postgres inside
 * this test. Only Google's page and Supabase's web layer are stood in for: `serve` answers their addresses.
 */
const HOME = "http://localhost:4174";
const CLAIM = "/claims/clm_fomc_abs_move_spx_v2";
const DB = "https://picks.invalid";
test.describe.configure({ mode: "serial" });

let t: TestDb;
test.beforeAll(async () => {
  t = await testDb();
});
test.afterAll(() => t.db.close());

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const CORS = { "access-control-allow-origin": HOME, "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

/** Answer the database's addresses for one person, and keep a list of what was asked. */
async function serve(context: BrowserContext, email: string, state = { down: false }) {
  const asked: string[] = [];
  let challenge = "";
  // Nothing in a test may reach the outside world. Routes added later are asked first.
  await context.route(/^https:/, (r) => r.abort());
  await context.route(`${DB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });
    asked.push(url.pathname);
    if (state.down) return route.abort();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });

    if (url.pathname === "/auth/v1/authorize") {
      challenge = url.searchParams.get("code_challenge")!;
      expect(url.searchParams.get("redirect_to")).toBe(`${HOME}/you/`);
      return route.fulfill({ status: 302, headers: { location: `${HOME}/you/?code=one-time` } });
    }
    if (url.pathname === "/auth/v1/token") {
      const { auth_code, code_verifier } = req.postDataJSON() as { auth_code: string; code_verifier: string };
      expect(auth_code).toBe("one-time");
      expect(createHash("sha256").update(code_verifier).digest("base64url")).toBe(challenge);
      const known = (await t.db.query<{ id: string }>("select id from auth.users where email = $1", [email])).rows[0];
      const id = known?.id ?? (await t.person(email));
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return json(200, { access_token: `${b64({ alg: "none" })}.${b64({ sub: id, exp, role: "authenticated" })}.x`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user: { id, email, aud: "authenticated", app_metadata: {}, user_metadata: {}, identities: [{ provider: "github", identity_data: { user_name: email.split("@")[0], avatar_url: "https://avatars.githubusercontent.com/u/1" } }], created_at: "2026-01-01" } });
    }
    const { sub } = JSON.parse(Buffer.from((req.headers().authorization ?? "..").split(".")[1] ?? "", "base64url").toString() || "{}") as { sub?: string };
    if (url.pathname === "/auth/v1/user") return json(200, { id: sub, email });
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: CORS });
    const role = sub ? "authenticated" : "anon";
    const table = /^\/rest\/v1\/(picks|profiles)$/.exec(url.pathname)?.[1];
    if (table) return json(200, await t.as(role, sub ?? null, `select * from public.${table} order by id`));
    const args = (req.postDataJSON() ?? {}) as { claim?: string; chosen?: string; kind?: string; what?: string; versions?: number; falsifier?: string | null };
    const call = { pick: ["select * from public.pick($1, $2)", [args.claim, args.chosen]], stop_pick: ["select public.stop_pick($1)", [args.claim]], delete_me: ["select public.delete_me()", []], suggest: ["select public.suggest($1, $2, $3, $4)", [args.kind, args.what, args.versions, args.falsifier]] }[url.pathname.replace("/rest/v1/rpc/", "")] as [string, unknown[]] | undefined;
    if (!call) return json(404, {});
    const rows = await t.as(role, sub ?? null, ...call);
    return url.pathname.endsWith("/pick") ? json(200, rows[0]) : route.fulfill({ status: 204, headers: CORS });
  });
  return { asked, state };
}
const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
};

test("a friend can tap a shared link and take the other side", async ({ browser }) => {
  const ann = await browser.newContext({ baseURL: HOME });
  const annDb = await serve(ann, "ann@example.com");
  const a = await ann.newPage();
  await a.goto(CLAIM);
  await expect(a.getByRole("heading", { name: "Which side are you on?" })).toBeVisible();
  await axe(a);
  await a.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(a.getByText("Sign in to lock in yes")).toBeVisible();
  expect(annDb.asked).toEqual([]); // reading and choosing contact nobody
  await axe(a);
  await a.getByRole("button", { name: "Continue with Google" }).click();
  await expect(a.getByRole("heading", { name: "You said yes" })).toBeVisible();
  expect(new URL(a.url()).pathname).toBe(CLAIM);
  await axe(a);
  await a.getByRole("button", { name: "Share", exact: true }).click();
  const post = new URL((await a.getByRole("link", { name: "X", exact: true }).getAttribute("href"))!);
  const shared = post.searchParams.get("url")!;

  const bob = await browser.newContext({ baseURL: HOME, viewport: { width: 390, height: 844 } });
  await serve(bob, "bob@example.com");
  const b = await bob.newPage();
  await b.goto(shared);
  await b.getByRole("button", { name: "Take the other side" }).click();
  await b.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(b.getByRole("heading", { name: "You said no" })).toBeVisible();
  expect((await t.db.query("select side from public.picks order by id")).rows).toEqual([{ side: "yes" }, { side: "no" }]);

  // Still signed in after a reload, and each sees only their own.
  await a.reload();
  await expect(a.getByRole("heading", { name: "You said yes" })).toBeVisible();
  await a.getByRole("banner").getByRole("link", { name: "Your account" }).click();
  await expect(a.getByRole("heading", { level: 1, name: "Your account" })).toBeVisible();
  await expect(a.getByText("ann", { exact: true })).toBeVisible();
  await expect(a.getByText("You said yes, since")).toBeVisible();
  await expect(a.getByText("You said no")).toHaveCount(0);
  await axe(a);

  // Switching keeps the old pick.
  await a.goto(CLAIM);
  await a.getByRole("button", { name: "Switch to no" }).click();
  await expect(a.getByRole("heading", { name: "You said no" })).toBeVisible();
  await a.getByRole("link", { name: "All your picks" }).click();
  await expect(a.getByRole("heading", { name: "Past picks" })).toBeVisible();

  // Take everything away, then delete it.
  const saved = a.waitForEvent("download");
  await a.getByRole("button", { name: "Download it all" }).click();
  expect((await saved).suggestedFilename()).toBe("spillover-my-data.json");
  await a.getByRole("button", { name: "Delete my account" }).click();
  await a.getByRole("button", { name: "Delete everything" }).click();
  await expect(a.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect((await t.db.query("select email from auth.users")).rows).toEqual([{ email: "bob@example.com" }]);
  expect((await t.db.query("select side from public.picks")).rows).toEqual([{ side: "no" }]);
  await a.reload();
  await expect(a.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await ann.close();
  await bob.close();
});

test("every page still works when the database is down", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: HOME });
  const { state } = await serve(context, "cat@example.com");
  const page = await context.newPage();
  await page.goto(CLAIM);
  await page.getByRole("button", { name: "No", exact: true }).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByRole("heading", { name: "You said no" })).toBeVisible();
  state.down = true;
  await page.reload();
  await expect(page.getByText("Picking is unavailable right now")).toBeVisible();
  await expect(page.getByTestId("score-line")).toBeVisible();
  for (const path of ["/", "/browse", "/news", "/method", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto("/you");
  await expect(page.getByText(/cannot be reached right now/)).toBeVisible();
  await context.close();
});

test("the privacy page is linked from every page and readable by everyone", async ({ page }) => {
  await page.route(/^https:/, (r) => r.abort());
  await page.goto(`${HOME}/`);
  await expect(page.getByRole("banner").getByRole("link", { name: "Your account" })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "When you sign in" })).toBeVisible();
  await axe(page);
});

test("the account icon stays on screen at every width", async ({ page }) => {
  await page.route(/^https:/, (r) => r.abort());
  await page.goto(`${HOME}/after/fed/sp500`);
  for (const width of [320, 390, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const box = await page.getByRole("banner").getByRole("link", { name: "Your account" }).boundingBox();
    expect(box!.x + box!.width, `at ${width}px`).toBeLessThanOrEqual(width);
  }
});

test("a hunch is read by the AI, checked, and suggested without saying who asked", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: HOME, viewport: { width: 390, height: 844 } });
  const db = await serve(context, "cat@example.com");
  const sent: string[] = [];
  const reader = { down: false };
  await context.route("https://hunch.invalid/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    sent.push(route.request().postData() ?? "");
    if (reader.down) return route.abort();
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ heard: { news: "cpi", market: "dollar", side: "up", wait: "none", once: false, outcome: false, versus: false } }) });
  });
  const page = await context.newPage();
  await page.goto("/submit");
  await page.getByRole("textbox", { name: "Your hunch" }).fill("greenback pops on price data");
  await page.getByRole("textbox", { name: "Your hunch" }).press("Enter");
  await expect(page.getByLabel("Which market")).toHaveValue("dollar");
  await expect(page.getByText("An AI sorted your words into these parts and saw no numbers.")).toBeVisible();
  expect(sent).toEqual([JSON.stringify({ hunch: "greenback pops on price data" })]);

  await page.getByLabel(/^How long/).selectOption("4");
  await expect(page.getByText("You have looked at 2 versions.")).toBeVisible();
  await page.getByRole("button", { name: "Suggest this" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  expect(db.asked).toEqual(["/rest/v1/rpc/suggest"]);
  const { rows } = await t.db.query("select kind, what, versions, falsifier from public.requests");
  expect(rows).toEqual([{ kind: "idea", what: "cpi|dollar|up|4|own", versions: 2, falsifier: null }]);

  // With the reader down the page still answers, by its own rules. A failed save says so and can be tried again.
  reader.down = true;
  db.state.down = true;
  await page.getByRole("textbox", { name: "Your hunch" }).fill("bitcoin goes up after the fed");
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByRole("heading", { name: "We can't test crypto yet" })).toBeVisible();
  await expect(page.getByText(/Fixed rules sorted your words/)).toBeVisible();
  await page.getByRole("button", { name: "Ask for this" }).click();
  await expect(page.getByText(/That did not save/)).toBeVisible();
  await axe(page);
  await context.close();
});
