import { expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { addressOf, button, expectAccessible, heading } from "./page.ts";

/** What people see if the app itself, or a part of it, does not arrive. See web/start.js. */

const LATE = "This is taking longer than usual";

/** Loses files whose names match, as often as it says. Returns how many were lost so far. */
async function lose(page: Page, files: RegExp, times = Infinity) {
  let lost = 0;
  await page.route(files, (route) => {
    if (lost >= times) return route.fallback();
    lost++;
    return route.abort();
  });
  return () => lost;
}

/** Anything that the content policy of a page has blocked. */
function watchPolicy(page: Page) {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (/content.security.policy/i.test(message.text())) blocked.push(message.text());
  });
  return blocked;
}

for (const [what, files] of [
  ["the app", /\/assets\/guest-[^/]+\.js$/],
  ["a part of the app", /\/assets\/(?!guest-)[^/]+\.js$/],
  ["the styles", /\/assets\/[^/]+\.css$/],
] as const) {
  test(`a link opens even if ${what} is lost on the way`, async ({ page }) => {
    const { links } = await seedLeo();
    const lost = await lose(page, files, 1);
    await page.goto(addressOf(links.class));
    await expect(heading(page, "Leo's birthday")).toBeVisible();
    await expect.poll(lost).toBe(1);
    await expect(heading(page, "Leo's birthday")).toHaveCSS("font-family", /Gabarito/);
    // The list may have been there before its styles were asked for again.
    await expect(heading(page, "One space puzzle")).toBeVisible();
  });
}

test("the letters are asked for together with the page, and only once", async ({ page }) => {
  const { links } = await seedLeo();
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("gabarito-latin-wght")) asked.push(request.url());
  });
  await page.goto(addressOf(links.class));
  await expect(heading(page, "One space puzzle")).toBeVisible();
  const early = page.locator('link[rel="preload"][as="font"]');
  await expect(early).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  expect(new Set(asked).size).toBe(1);
  expect(asked[0]).toContain(await early.getAttribute("href"));
});

test("without a connection, a guest is told so and can try the same link again", async ({
  page,
}) => {
  const { links } = await seedLeo();
  const blocked = watchPolicy(page);
  await lose(page, /\/assets\//);
  await page.goto(addressOf(links.class));
  await expect(heading(page, LATE)).toBeVisible();
  await expect(page.getByText("Check your connection and try again.")).toBeVisible();
  await expect(page.locator("main")).toHaveCSS("text-align", "center");
  await expectAccessible(page);
  await page.unroute(/\/assets\//);
  await button(page, "Try again").click();
  await expect(heading(page, "One space puzzle")).toBeVisible();
  expect(blocked).toEqual([]);
});

test("an organiser is told the same, in their own language", async ({ browser }) => {
  const page = await (await browser.newContext({ locale: "de-AT" })).newPage();
  await lose(page, /\/assets\//);
  await page.goto("/");
  await expect(heading(page, "Das dauert länger als sonst")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await page.unroute(/\/assets\//);
  await button(page, "Noch einmal versuchen").click();
  await expect(page.getByLabel("Für wen ist das?")).toBeVisible();
  await page.context().close();
});

test("an app that arrives very late still starts", async ({ page }) => {
  const { links } = await seedLeo();
  await page.clock.install();
  let arrive = () => {};
  const late = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/\/assets\/guest-[^/]+\.js$/, async (route) => {
    await late;
    await route.continue();
  });
  await page.goto(addressOf(links.class), { waitUntil: "commit" });
  await expect(page.locator("#root")).toBeAttached();
  await expect(heading(page, LATE)).toHaveCount(0);
  await page.clock.fastForward(11_000);
  await expect(heading(page, LATE)).toBeVisible();
  arrive();
  await expect(heading(page, "One space puzzle")).toBeVisible();
  await expect(heading(page, LATE)).toHaveCount(0);
});

test("the list is on its way before the app is, and is asked for only once", async ({ page }) => {
  const { links } = await seedLeo();
  const list = `/api/guest/lists/${links.class.publicId}`;
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (["/api/guest/exchange", list].includes(pathname)) asked.push(pathname);
  });
  // Holds back the app until the answer is there, so it can't have been the app that asked.
  let answer: Promise<unknown>;
  await page.route(/\/assets\/guest-[^/]+\.js$/, async (route) => {
    await answer;
    await route.continue();
  });
  answer = page.waitForResponse("**/api/guest/exchange");
  await page.goto(addressOf(links.class));
  await expect(heading(page, "One space puzzle")).toBeVisible();
  expect(asked).toEqual(["/api/guest/exchange"]);

  // This browser is known by now, and the address has no secret any more.
  answer = page.waitForResponse(`**${list}`);
  await page.reload();
  await expect(heading(page, "One space puzzle")).toBeVisible();
  expect(asked).toEqual(["/api/guest/exchange", list]);
});

test("a page that breaks says so instead of staying white", async ({ page }) => {
  const { links } = await seedLeo();
  // No version of our server answers like this. It stands for any mistake in the page itself.
  await page.route("**/api/guest/exchange", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), wishes: [null] } });
  });
  await page.goto(addressOf(links.class));
  await expect(heading(page, "This page can’t be shown")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Load again").click();
  await expect(heading(page, "One space puzzle")).toBeVisible();
});
