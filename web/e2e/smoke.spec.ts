import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { SiteData } from "../src/generated/site";
import { EMPTY_FORM } from "../src/lib/claimForm";
import { draftIdea } from "../src/lib/ideas";

// Live headlines come from GDELT while a page is open; tests use the site data only, so they never
// depend on today's news or on GDELT being reachable.
test.beforeEach(async ({ page }) => {
  await page.route("https://api.gdeltproject.org/**", (route) => route.abort());
});


test("loads the site, opens a claim and reads its chain", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The production build ships a Content-Security-Policy; any violation is a broken feature.
  page.on("console", (m) => {
    if (/content security policy|refused to (load|apply|execute|connect)/i.test(m.text())) errors.push(m.text());
  });

  await page.goto("/browse");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Browse claims");
  await expect(page.getByTestId("synthetic-banner")).toBeVisible();
  await page.getByRole("link", { name: /When the Fed announces rates, the S&P 500 should move more than usual/ }).first().click();
  await expect(page).toHaveURL(/\/claims\/clm_fomc_abs_move_spx_v\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("S&P 500");
  await expect(page.getByText(/On FOMC decision days, the S&P 500/).first()).toBeVisible();
  await page.getByText("How the claim is wired").click();
  // The claim reads as a labeled chain: every step names its role in plain words, so no legend is needed.
  const path = page.getByTestId("spillover-path");
  await expect(path).toBeVisible();
  for (const role of ["Who", "What happens", "Which market", "Measured against", "Rules applied", "Frozen predictions"]) {
    await expect(path.getByText(role, { exact: false }).first()).toBeVisible();
  }
  await expect(path.getByText("S&P 500").first()).toBeVisible();

  // Evidence tab: the chart, with its table alternative one click away.
  await page.getByRole("tab", { name: "Evidence" }).click();
  await expect(page.getByTestId("event-window-chart")).toBeVisible();
  await page.getByRole("button", { name: "table", exact: true }).click();
  await expect(page.getByRole("table", { name: /Mean abnormal path/ })).toBeVisible();

  // Challenge tab: structured lanes, with pull-request links pre-filled from the templates.
  await page.getByRole("tab", { name: /Opposite sides/ }).click();
  await expect(page.getByRole("heading", { name: /Challenges \(0\)/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Replications \(0\)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Propose a replication (pull request)" })).toHaveAttribute(
    "href",
    /github\.com\/McMuf\/Spillover\/new\/main\/replications\?filename=rep_REPLACE_ME_v1\.yaml/,
  );
  // Registered claims are open to challenge, so the "draft" notice must not appear.
  await expect(page.getByRole("note").filter({ hasText: "This claim is a draft" })).toHaveCount(0);

  // Forward log: real frozen predictions once the ledger has them; nothing is backfilled.
  await page.getByRole("tab", { name: /Forward log/ }).click();
  // Either the frozen predictions (with hashes) or the honest empty state; never invented rows.
  await expect(
    page.getByRole("region", { name: "Frozen forward predictions (scrollable)" }).or(page.getByText("Nothing here is backfilled.")),
  ).toBeVisible();

  expect(errors).toEqual([]);
});

test("submit form validates live and the scoreboard states what is missing", async ({ page }) => {
  await page.goto("/submit?view=lab");
  await expect(page.getByTestId("problems")).toContainText("Choose a kind of event.");
  await expect(page.getByTestId("problems")).not.toContainText(/must|_ME|instrument\./);
  // Asking what is missing puts each sentence next to its own field.
  await page.getByRole("button", { name: "Show me what is missing" }).click();
  await expect(page.getByLabel(/Your GitHub username/)).toHaveAccessibleDescription(/Add your GitHub username/);

  await page.getByLabel(/Your idea/).fill("After a headline, the stock falls by more than the market explains.");
  await page.getByLabel(/Pick the kind of event/).selectOption("FOMC_DECISION");
  await page.getByLabel(/Companies or institutions/).fill("ABC");
  await page.getByLabel(/The stock, index or currency/).fill("ABC");
  await page.getByRole("button", { name: "Write it for me" }).click();
  await expect(page.getByLabel(/Written before any new event/)).toHaveValue(/After 8 new events/);
  await page.getByLabel(/Your GitHub username/).fill("someone");
  await page.getByText("Advanced (filled in for you)").click();
  await expect(page.getByLabel("Claim id")).toHaveValue("clm_fomc_decision_abc_down_v1");
  await page.getByLabel("Claim id").fill("clm_demo_v1");
  await expect(page.getByText("Every part of the claim file is filled in properly.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open pull request on GitHub" })).toHaveAttribute(
    "href",
    /github\.com\/McMuf\/Spillover\/new\/main\/claims\?filename=clm_demo_v1\.yaml/,
  );

  // Every registered claim is listed with nothing graded yet. The count comes from the site data,
  // so registering a new claim never breaks this test.
  const site = (await (await page.request.get("/data/site.json")).json()) as {
    scoreboard: { claims: { effective_events: number }[] };
  };
  const registered = site.scoreboard.claims.length;
  expect(registered).toBeGreaterThanOrEqual(3);
  await page.goto("/scoreboard");
  const table = page.getByRole("table", { name: "Scoreboard by claim" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(registered + 1); // + header
  await expect(table.getByText("Being tested")).toHaveCount(registered);
  await expect(table.getByText(/^\d+ of 8$/)).toHaveCount(registered);
  await expect(page.getByText("No placebo claim has shown a significant result.")).toBeVisible();
});

test("the claim form guides a one-off idea and fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/submit?view=lab");
  await expect(page.getByRole("heading", { name: "From a news story to a claim" })).toBeVisible();
  await page.getByLabel(/Your idea/).fill("All flights were grounded today, so airline stocks will fall.");
  await expect(page.getByText(/sounds like one specific event/)).toBeVisible();
  await page.getByLabel(/Pick the kind of event/).selectOption("FOMC_DECISION");
  await expect(page.getByText(/past events in the data/)).toBeVisible();
  await page.getByLabel(/The stock, index or currency/).fill("NOT_PRICED");
  await expect(page.getByText(/NOT_PRICED is not priced yet/)).toBeVisible();
  await expect(page.getByTestId("plain-sentence")).toContainText("When the Federal Reserve announces");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("news opens a story with its four tabs, and an untested kind of event leads to the claim form", async ({ page }) => {
  await page.goto("/feed"); // the old address still works
  await expect(page).toHaveURL(/\/news$/);
  await expect(page.getByRole("heading", { level: 1, name: "News" })).toBeVisible();
  await page.getByRole("button", { name: /On the record/ }).click();
  await page.getByRole("main").getByRole("listitem").getByRole("link").first().click();
  for (const tab of ["About", "Market implications", "Stakeholders", "Data"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByRole("tabpanel")).toBeVisible();
  }
  await page.getByRole("tab", { name: "About" }).click();
  await expect(page.getByText("Spillover links to sources and never copies articles.")).toBeVisible();
});

test("a story with no claim offers to start one with its event type chosen", async ({ page }) => {
  await page.route("**/data/site.json", async (route) => {
    const res = await route.fetch();
    const site = (await res.json()) as { news: unknown[] };
    site.news = [
      {
        event_id: "cyber_incident_2026-11-17_ab12cd34",
        event_type: "CYBER_INCIDENT",
        origin: "filings",
        date: "2026-11-17",
        entities: ["ACAIR"],
        scheduled: false,
        sources: [{ title: "Acme Air Inc (ACAIR) 8-K Item 1.05: Material Cybersecurity Incidents", url: "https://www.sec.gov/x", source: "sec-8k", published_at: "2026-11-17T21:30:00Z" }],
        claim_ids: [],
      },
    ];
    await route.fulfill({ response: res, json: site });
  });
  await page.goto("/events/cyber_incident_2026-11-17_ab12cd34");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Acme Air Inc/);
  await page.getByRole("tab", { name: "Market implications" }).click();
  await page.getByRole("link", { name: "Write a claim about events like this" }).click();
  await expect(page.getByLabel(/Pick the kind of event/)).toHaveValue("CYBER_INCIDENT");
});

test("latest headlines link out safely, tag testable ones, and switch to the record", async ({ page }) => {
  await page.route("**/data/site.json", async (route) => {
    const res = await route.fetch();
    const site = (await res.json()) as { headlines: unknown[]; meta: { priced_symbols: string[] } };
    site.meta.priced_symbols.push("COIN"); // "Testable" needs a company we have prices for
    site.headlines = [
      { headline_id: "gdelt-1", title: "SEC charges Coinbase with operating an unregistered exchange", url: "https://x.example/1", domain: "x.example", seen_at: "2026-11-18T01:15:00Z", event_type: "REGULATORY_ACTION", entities: ["COIN"], confidence: "high" },
      { headline_id: "gdelt-3", title: "Fed holds interest rates steady", url: "https://z.example/3", domain: "z.example", seen_at: "2026-11-17T23:00:00Z", event_type: "NONE", entities: [], confidence: "low" },
      { headline_id: "gdelt-2", title: "Analyst reacts to widespread tech issues", url: "https://y.example/2", domain: "y.example", seen_at: "2026-11-18T01:00:00Z", event_type: "NONE", entities: [], confidence: "medium" },
    ];
    await route.fulfill({ response: res, json: site });
  });
  await page.goto("/news");
  const first = page.getByRole("link", { name: /SEC charges Coinbase/ });
  await expect(first).toHaveAttribute("href", "https://x.example/1");
  await expect(first).toHaveAttribute("rel", /noopener/);
  await expect(page.getByText("Testable", { exact: true })).toHaveCount(1);
  // News we have a record for leads, with what happened the last times beside it.
  const stories = page.getByTestId("lead-story");
  await expect(stories).toHaveCount(2);
  await expect(stories.first()).toContainText("Fed holds interest rates steady");
  await expect(stories.first().getByTestId("past-times")).toContainText(/What happened the last \d+ times/);
  await expect(stories.first().getByTestId("past-times")).toContainText("Ordinary days would give about half");
  await expect(stories.first().getByRole("link", { name: /^S&P 500/ })).toHaveAttribute("href", /\/after\/fed\/sp500$/);
  await expect(page.getByRole("complementary", { name: "More headlines" })).toContainText("Analyst reacts");
  await expect(page.getByText("GDELT Project").first()).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: /On the record/ }).click();
  await expect(page.getByText(/Events in the record/)).toBeVisible();
});

test("a claim's author links to a profile with their claims and track record", async ({ page }) => {
  await page.goto("/claims/clm_fomc_abs_move_spx_v1");
  await page.getByRole("link", { name: "McMuf" }).first().click();
  await expect(page).toHaveURL(/\/people\/McMuf$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("McMuf");
  await expect(page.getByRole("heading", { name: "Track record" })).toBeVisible();
  await expect(page.getByText("No verdicts yet.", { exact: false })).toBeVisible();
  await page.goto("/people/no-such-person");
  await expect(page.getByText(/has anything on the record/)).toBeVisible();
});

test("a claim shows its number beside what a normal day gives, and names a side only when it is clear", async ({ page }) => {
  await page.goto("/claims/clm_fomc_abs_move_spx_v1");
  const summary = page.getByRole("complementary", { name: "Claim summary" });
  await expect(summary.getByTestId("claim-number")).toBeVisible();
  await expect(summary).toContainText("50% is typical");
  const verdict = summary.getByText(/^(Bigger|Smaller) moves than usual$|^Too close to call$/);
  const words = (await verdict.textContent()) ?? "";
  await expect(verdict).toHaveClass(words.includes("Too close") ? /text-muted/ : /text-accent/);
});

test("the Questions page drafts a question and hands it to GitHub, posting nothing itself", async ({ page }) => {
  await page.goto("/questions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questions");
  await page.getByRole("button", { name: "Do airline stocks fall after a big outage?" }).click();
  const go = page.getByRole("link", { name: /Continue on GitHub/ });
  const href = new URL((await go.getAttribute("href")) ?? "");
  expect(href.origin + href.pathname).toMatch(/^https:\/\/github\.com\/McMuf\/Spillover\/discussions\/new/);
  expect(href.searchParams.get("title")).toBe("Do airline stocks fall after a big outage?");
  await expect(go).toHaveAttribute("rel", /noopener/);
  // Not in the menus: reached from the footer's Community page.
  await page.goto("/");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Questions" })).toHaveCount(0);
  await page.getByRole("contentinfo").getByRole("link", { name: "Community" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: /^Questions/ })).toHaveAttribute("href", "/questions");
});


test("a hunch about a trend leads to something that can be checked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/submit");
  await page.getByRole("textbox", { name: "Your hunch" }).fill("the industry is moving towards AI so the nasdaq will go up");
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByTestId("snag")).toContainText("a slow change, not one day's news");
  await page.getByRole("group", { name: "How the Nasdaq moved after" }).getByRole("button", { name: "Inflation reports" }).click();
  await expect(page.getByTestId("snag")).toHaveCount(0);
  await expect(page.getByTestId("past-answer")).toContainText(/The Nasdaq rose after \d+ of \d+ inflation reports/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("an idea that is already being tested leads to its claim, whichever way it points", async ({ page }) => {
  await page.goto("/claims/clm_fomc_nasdaq_beyond_spx_v2");
  await page.getByRole("tab", { name: /Opposite sides/ }).click();
  await expect(page.getByText("this test settles both sides")).toBeVisible();
  await page.getByRole("link", { name: "Try another window or market" }).click();
  const twin = page.getByTestId("already-tested");
  await expect(twin.getByRole("link", { name: /Nasdaq/ })).toHaveAttribute("href", "/claims/clm_fomc_nasdaq_beyond_spx_v2");
  await expect(page.getByText("Open pull request on GitHub")).toHaveCount(0);
  await page.getByRole("radio", { name: "Within 1 week" }).click();
  await expect(twin).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show me what is missing" })).toBeVisible();
});

test("the form and the engine agree on what counts as the same idea", async ({ page }) => {
  const site = (await (await page.request.get("/data/site.json")).json()) as SiteData;
  expect(site.claims.length).toBeGreaterThan(0);
  for (const { claim: c, idea } of site.claims) {
    const form = { ...EMPTY_FORM, eventType: c.event_type, entities: c.trigger_entities.join(", "), venue: c.instrument.venue, symbol: c.instrument.symbol, windowEnd: c.window.end, measure: c.measure, baseline: c.baseline, basket: c.instrument.basket?.join(", ") ?? "", factors: c.factors?.join(", ") ?? "", reportedBy: c.reported_by ?? [] };
    expect(draftIdea(form, site.taxonomy), c.id).toBe(idea);
  }
});

test("a vague question gets guardrails, not a verdict", async ({ page }) => {
  await page.goto("/submit?view=lab");
  await page.getByLabel(/Your idea/).fill("Will the war in Iran lower oil prices?");
  await expect(page.getByText(/reads as a question/)).toBeVisible();
  await expect(page.getByText(/not by an AI/)).toBeVisible();
});

test("a claim's address has its own title, description and share image before any script runs", async ({ page }) => {
  const res = await page.request.get("/claims/clm_fomc_abs_move_spx_v2/");
  const html = await res.text();
  expect(html).toMatch(/<title>Testing: The S&amp;P 500 moves more than usual after Fed rate decisions \| Spillover<\/title>/);
  expect(html).toMatch(/<meta property="og:description" content="[^"]*Across \d+ past Fed rate decisions/);
  const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1] ?? "";
  const card = await page.request.get(new URL(image).pathname);
  expect(card.headers()["content-type"]).toBe("image/jpeg");
  expect((await card.body()).length).toBeGreaterThan(5_000);
});

test("links from before the site had real addresses still open the right page", async ({ page }) => {
  await page.goto("/#/claims/clm_fomc_abs_move_spx_v1");
  await expect(page).toHaveURL(/\/claims\/clm_fomc_abs_move_spx_v1$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("S&P 500");
  // The same when an old link is pasted into a tab that is already open on the site.
  await page.evaluate(() => { window.location.hash = "#/method"; });
  await expect(page).toHaveURL(/\/method$/);
  await expect(page).toHaveTitle("How it works | Spillover");
  await page.goto("/#/embed/claims/clm_fomc_abs_move_spx_v1");
  await expect(page.getByTestId("embed-card")).toBeVisible();
});

test("an address with no page of its own says so inside the site", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("link", { name: "Spillover" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("browse groups claims by topic, filters from the address, and hides control tests until asked", async ({ page }) => {
  await page.goto("/explore?market=SPX"); // the old address keeps its filters
  await expect(page).toHaveURL(/\/browse\?market=SPX$/);
  const cards = page.getByTestId("claim-card");
  await expect(cards.first()).toContainText("When the Fed announces rates, the S&P 500 should move more than usual within 2 trading days");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/browse$/);
  await expect(page.getByRole("heading", { level: 2, name: "Fed & Macro" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Control test" })).toHaveCount(0);
  const before = await cards.count();

  await page.getByRole("switch", { name: "Show control tests" }).click();
  await expect(page).toHaveURL(/control=1/);
  await expect(page.getByRole("heading", { level: 2, name: "Control test" })).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(before);
  await page.getByRole("switch", { name: "Show control tests" }).click();
  await expect(page).toHaveURL(/\/browse$/);

  await page.getByLabel("Topic").selectOption("Fed & Macro");
  await expect(page).toHaveURL(/topic=Fed/);
  await page.reload();
  await expect(page.getByLabel("Topic")).toHaveValue("Fed & Macro");
  // Searching keeps the filters; the whole card opens the claim.
  await page.getByRole("searchbox", { name: "Search claims" }).first().fill("jobs");
  await expect(page).toHaveURL(/topic=Fed.*q=jobs/);
  await expect(cards).toHaveCount(1);
  await expect(page).not.toHaveURL(/control=/); // switched off above, and it stays off
  await cards.first().getByTestId("mini-bars").scrollIntoViewIfNeeded();
  const bars = (await cards.first().getByTestId("mini-bars").boundingBox())!;
  await page.mouse.click(bars.x + bars.width / 2, bars.y + bars.height / 2); // even on its chart
  await expect(page).toHaveURL(/\/claims\/clm_jobs/);
});

test("every page fits a phone screen, with nothing cut off at the side", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/data/site.json", async (route) => {
    const res = await route.fetch();
    const site = (await res.json()) as { events: { event_id: string; source: string }[]; news: { event_id: string; sources: { url: string | null; source: string }[] }[] };
    const long = "https://www.federalreserve.gov/monetarypolicy/a-very-long-address-that-does-not-break-anywhere-fomccalendars.htm";
    for (const s of site.news) for (const x of s.sources) x.url = long;
    for (const e of site.events) e.source = long;
    await route.fulfill({ response: res, json: site });
  });
  for (const path of ["/", "/after", "/after/fed/sp500", "/browse?control=1", "/news", "/method", "/events/fomc_2025-12-17", "/claims/clm_fomc_abs_move_spx_v1#verify", "/people/McMuf", "/community", "/embed/claims/clm_fomc_abs_move_spx_v1"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
});

test("the menu has four links, marks where you are, and old addresses lead to the new pages", async ({ page }) => {
  await page.goto("/after/fed/sp500");
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link")).toHaveText(["Look it up", "Browse", "News", "How it works"]);
  await expect(menu.getByRole("link", { name: "Look it up" })).toHaveAttribute("aria-current", "true");
  await menu.getByRole("link", { name: "Browse" }).click();
  await expect(menu.getByRole("link", { name: "Browse" })).toHaveAttribute("aria-current", "page");
  for (const [old, now] of [["/claims", "/browse"], ["/explore", "/browse"], ["/feed", "/news"], ["/#/explore", "/browse"], ["/#/claims", "/browse"]] as const) {
    await page.goto(old);
    await expect(page).toHaveURL(new RegExp(`${now}$`));
  }
});

test("on a phone the menu is a bar at the bottom, and search is on Browse", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu).toHaveCount(1);
  expect((await menu.boundingBox())!.y).toBeGreaterThan(700);
  await menu.getByRole("link", { name: "Browse" }).click();
  await page.getByRole("searchbox", { name: "Search claims" }).fill("jobs");
  await expect(page).toHaveURL(/q=jobs/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});

test("a card's Verify link opens the proof on the claim's page", async ({ page }) => {
  await page.goto("/browse");
  const card = page.getByTestId("claim-card").first();
  await expect(card).toContainText(/Locked \d+ \w+ \d{4}/);
  await expect(card).not.toContainText("Bitcoin");
  await card.getByRole("link", { name: "Verify" }).click();
  await expect(page).toHaveURL(/#verify$/);
  await expect(page.getByRole("heading", { name: "Check the dates yourself" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See its history" })).toHaveAttribute("href", /github\.com\/McMuf\/Spillover\/commits\/main\/claims\/clm_/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("the form says how likely a clear answer is, and asking for more events improves it", async ({ page }) => {
  await page.goto("/submit?eventType=CPI_RELEASE&symbol=SPX&direction=swing&view=lab");
  const chance = page.getByTestId("chance");
  await expect(chance).toContainText("8 events would show it");
  const first = await chance.textContent();
  await page.getByText("Advanced (filled in for you)").click();
  await page.getByLabel("New events needed for a verdict").fill("100");
  await expect(chance).toContainText("100 events would show it");
  expect(await chance.textContent()).not.toBe(first);

  await page.getByRole("radio", { name: /Goes up/ }).click();
  await expect(chance).toContainText("The check on your pull request will estimate this");
});

test("sharing a claim shows its real cards, and each link carries the card that was picked", async ({ page }) => {
  await page.goto("/claims/clm_fomc_abs_move_spx_v2");
  await expect(page.getByTestId("score-line")).toBeVisible();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Share this claim" });
  const card = sheet.getByRole("img", { name: /^The card:/ });
  for (const [name, kind] of [["Score", "score"], ["Past record", "past"]] as const) {
    await sheet.getByRole("button", { name }).click();
    await expect.poll(() => card.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1200);
    const shown = (await card.getAttribute("src"))!;
    expect(shown).toContain(`-${kind}.jpg`);
    // What X reads from the posted link is the same picture, at an address of its own.
    const url = new URL(new URL((await sheet.getByRole("link", { name: "X", exact: true }).getAttribute("href"))!).searchParams.get("url")!);
    expect(url.searchParams.get("r")).toMatch(/^\d+$/);
    const html = await (await page.request.get(url.pathname)).text();
    const image = new URL(/<meta property="og:image" content="([^"]+)"/.exec(html)![1]!);
    expect(image.pathname).toBe(shown);
    expect(image.search).toMatch(/^\?v=[0-9a-f]{10}$/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    // Messaging apps skip pictures much over half a megabyte.
    expect((await (await page.request.get(shown)).body()).length).toBeLessThan(500_000);
  }
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
  expect(axe.violations).toEqual([]);
  await sheet.getByRole("button", { name: "Instagram" }).click();
  const tall = sheet.getByRole("img", { name: /^The picture for Instagram/ });
  for (const [name, height] of [["Story", 1920], ["Post", 1350]] as const) {
    await sheet.getByRole("button", { name, exact: true }).click();
    await expect.poll(() => tall.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([1080, height]);
  }
  expect((await new AxeBuilder({ page }).include("[role=dialog]").analyze()).violations).toEqual([]);
  const [file] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  expect(file.suggestedFilename()).toBe("spillover-clm_fomc_abs_move_spx_v2-past-post.jpg");
});

test("a card's address opens the claim", async ({ page }) => {
  await page.goto("/claims/clm_fomc_abs_move_spx_v2/past/?r=0");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Does the S&P 500 move more than usual on Fed days?");
});

test("a hunch in plain words becomes a sentence you can change, with an answer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: "Or type your own hunch" }).click();
  await page.getByRole("textbox", { name: "Your hunch" }).fill("something happens to the nasdaq after inflation reports");
  await page.getByRole("button", { name: "Check it" }).click();
  // One thing is not said and changes the test, so it asks. Nothing is answered yet.
  await expect(page.getByRole("heading", { name: "What do you think happens?" })).toBeVisible();
  await expect(page.getByTestId("past-answer")).toHaveCount(0);
  await page.getByRole("button", { name: "It goes down" }).click();
  const said = page.getByTestId("past-answer");
  await expect(said).toContainText(/The Nasdaq fell after \d+ of \d+ inflation reports/);
  await expect(said).toContainText("not that the news caused it");
  await expect(said).toContainText("A verdict comes from new events");

  // The part we guessed says so, until it is chosen.
  await expect(page.getByLabel("How long (our guess)")).toHaveValue("1");
  await page.getByLabel(/^How long/).selectOption("20");
  await expect(page.getByLabel("How long", { exact: true })).toHaveValue("20");
  await expect(said).toContainText("Cannot tell");
  await expect(page.getByRole("button", { name: /Suggest this|Put it forward/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Check the next trading day" }).click();

  // Lab holds the same idea, and what is typed there is still there on the way back.
  await page.getByRole("button", { name: "Lab", exact: true }).click();
  await expect(page.getByLabel(/Pick the kind of event/)).toHaveValue("CPI_RELEASE");
  await expect(page.getByRole("radio", { name: /Goes down/ })).toBeChecked();
  await page.getByLabel(/Your GitHub username/).fill("someone");
  await page.getByRole("button", { name: "Simple", exact: true }).click();
  await expect(page.getByLabel("Which market")).toHaveValue("nasdaq");
  await page.getByRole("button", { name: "Lab", exact: true }).click();
  await expect(page.getByLabel(/Your GitHub username/)).toHaveValue("someone");
  await page.getByText("See the claim file").click();
  await expect(page.getByTestId("yaml-preview")).toContainText("versions_previewed: 2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("an idea that is already being tested leads to its claim, and a file can be brought in", async ({ page }) => {
  await page.goto("/submit");
  await page.getByRole("textbox", { name: "Your hunch" }).fill("stocks swing more on fed days");
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByTestId("already-tested")).toContainText("Your hunch is the yes side of this claim");
  await page.getByRole("link", { name: "Follow this" }).click();
  await expect(page).toHaveURL(/\/claims\/clm_fomc_abs_move_spx_v\d+/);

  await page.goto("/submit?view=lab");
  await page.getByText("Start from a claim file").click();
  await page.getByLabel("Paste the file here").fill("nonsense");
  await page.getByRole("button", { name: "Fill in the form" }).click();
  await expect(page.getByText("That does not look like a claim file.")).toBeVisible();
  await page.getByLabel(/or choose a file/).setInputFiles("../claims/clm_fomc_abs_move_spx_v2.yaml");
  await expect(page.getByLabel("Claim id")).toHaveValue("clm_fomc_abs_move_spx_v2");
  await expect(page.getByRole("radio", { name: /Bigger swings/ })).toBeChecked();
});

test("a claim can be cited in five styles, and its report prints on white", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/claims/clm_fomc_abs_move_spx_v1");
  await page.getByRole("button", { name: "Cite" }).click();
  const panel = page.getByRole("dialog", { name: "Cite this claim" });
  for (const style of ["APA", "MLA", "Chicago", "BibTeX", "RIS"]) {
    await panel.getByRole("button", { name: style }).click();
    await expect(panel.getByTestId("citation")).toContainText(/(in progress|stopped at|finished|draft)/i);
    await expect(panel.getByTestId("citation")).toContainText("clm");
  }
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
  expect(axe.violations).toEqual([]);
  await panel.getByRole("button", { name: "APA" }).click();
  await panel.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Spillover claim clm_fomc_abs_move_spx_v1");
  const saving = page.waitForEvent("download");
  await panel.getByRole("button", { name: "RIS" }).click();
  await panel.getByRole("button", { name: "Save as .ris" }).click();
  expect((await saving).suggestedFilename()).toBe("clm_fomc_abs_move_spx_v1.ris");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await page.getByRole("link", { name: "Full report" }).click();
  await expect(page.getByTestId("report").getByRole("heading", { level: 2 })).toHaveCount(9);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" }).first()).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
});
