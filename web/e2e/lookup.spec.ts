import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("https://api.gdeltproject.org/**", (route) => route.abort());
});

const PAGE = "/after/fed/sp500";

test("a lookup page answers first, and a tap on a past report says what happened", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What usually happens to the S&P 500 after Fed decisions?");
  await expect(page.getByTestId("answer")).toHaveText(/moved more than on a normal day after \d+ of \d+ Fed decisions since .+ Ordinary days would give about \d+\./);
  await expect(page.getByText("not that the news caused it")).toBeVisible();

  const marks = page.getByTestId("report-strip").getByRole("button");
  const told = page.getByTestId("report-strip").getByRole("status");
  const last = await told.textContent();
  await marks.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(told).not.toHaveText(last ?? "");
  await marks.first().click();
  await expect(told).toContainText(/over that day and the next/);

  await page.getByRole("navigation", { name: "Report" }).getByRole("link", { name: "Jobs reports" }).click();
  await expect(page).toHaveURL(/\/after\/jobs\/sp500$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("after jobs reports?");
});

test("Lab adds the numbers, is remembered, and travels in the link", async ({ page, browser }) => {
  await page.goto(PAGE);
  await expect(page.getByTestId("lab")).toHaveCount(0); // Simple is the default
  await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Lab" }).click();
  await expect(page).toHaveURL(/view=lab/);
  await expect(page.getByTestId("lab")).toContainText("95% range");
  const answer = await page.getByTestId("answer").textContent();
  // Lab's table and the sentence agree: as many "Yes" rows as the answer says.
  const yes = await page.getByTestId("lab").getByRole("cell", { name: "Yes", exact: true }).count();
  expect(answer).toContain(`after ${yes} of `);

  const link = page.url();
  await page.goto("/after/jobs/sp500"); // remembered on the next page, and put in its address
  await expect(page.getByTestId("lab")).toBeVisible();
  await expect(page).toHaveURL(/view=lab/);

  const other = await browser.newPage(); // someone else opens the shared link
  await other.goto(link);
  await expect(other.getByTestId("lab")).toBeVisible();
  await other.getByRole("group", { name: "View" }).getByRole("button", { name: "Simple" }).click();
  await expect(other.getByTestId("lab")).toHaveCount(0);
  await other.close();
});

for (const width of [390, 1440]) {
  test(`the lookup page fits and is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${PAGE}?view=lab`);
    await expect(page.getByTestId("lab")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
}

test("a lookup that does not exist says so", async ({ page }) => {
  await page.goto("/after/fed/bananas");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("the comparison page warns about luck, shows ranges and leads to each answer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/after");
  await expect(page.getByTestId("answer")).toContainText(/We checked \d+ pairings/);
  await expect(page.getByTestId("luck")).toContainText("by luck");
  await expect(page.getByRole("img", { name: /range \d+% to \d+%/ }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await page.getByRole("main").getByRole("listitem").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/after\/[a-z]+\/[a-z0-9]+$/);
});

test("the home page leads to an answer, offers a reminder, and remembers pages in this browser only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What usually happens after the news?");
  await page.getByRole("combobox", { name: /^After/ }).selectOption("jobs");
  await page.getByRole("combobox", { name: /^what happens to/ }).selectOption("dollar");
  await page.getByRole("button", { name: "Show me" }).click();
  await expect(page).toHaveURL(/\/after\/jobs\/dollar$/);
  await expect(page.getByTestId("answer")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("You looked at")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByText("You looked at")).toHaveCount(0);

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});
