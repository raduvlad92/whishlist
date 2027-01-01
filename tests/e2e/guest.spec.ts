import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { internal } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { runMutation, runQuery, seedLeo } from "../backend.ts";
import type { Link } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  expectNothingToChoose,
  heading,
  holdEnter,
  returnToTab,
  shop,
} from "./page.ts";

const choose = (page: Page, option: string) =>
  page.getByRole("button", { name: `I’ll get this: ${option}` });

/** Opens a link in a separate browser and records everything the server sends to it. */
async function visit(browser: Browser, link: Link, prepare?: (page: Page) => Promise<unknown>) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await prepare?.(page);
  const received: string[] = [];
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  page.on("response", async (response) => {
    if (response.url().includes("/api/")) received.push(await response.text().catch(() => ""));
  });
  await page.goto(addressOf(link));
  await expect(page.getByRole("heading", { name: "One space puzzle" })).toBeVisible();
  return { context, page, received, hosts };
}

// Pages left open would keep checking for changes while other tests run.
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("reserving Mars on one phone closes the puzzle on the other", async ({ browser }) => {
  const { links } = await seedLeo();
  const parent = await visit(browser, links.class);
  const grandma = await visit(browser, links.family);
  await expect(choose(grandma.page, "Moon")).toBeVisible();
  await expect(choose(grandma.page, "Galaxy")).toBeVisible();
  await expectAccessible(parent.page);

  await choose(parent.page, "Mars").click();
  await expect(parent.page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expect(parent.page.getByText("You still need to buy it.", { exact: true })).toBeVisible();
  await expect(parent.page.getByRole("status")).toHaveText(
    "One space puzzle, Mars is reserved for you. You still need to buy it.",
  );
  await expect(parent.page.getByRole("heading", { name: "One space puzzle" })).toBeFocused();
  await expectAccessible(parent.page);

  await returnToTab(grandma.page);
  await expect(grandma.page.getByText("Someone has this covered.")).toBeVisible();
  await expectNothingToChoose(grandma.page);
  await expectAccessible(grandma.page);

  // In another browser, a gift of your own looks like anybody's, so the page says where to look.
  const hint = "Is one of these yours? Open the list on the device";
  await grandma.page.reload();
  await expect(grandma.page.getByText(hint)).toBeVisible();
  await expectAccessible(grandma.page);
  await parent.page.reload();
  await expect(parent.page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expect(parent.page.getByText(hint)).toHaveCount(0);
});

test("a card with several options says that one of them is enough", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  const hint = page.getByText("One of these is enough.");
  await expect(hint).toBeVisible();
  await choose(page, "Moon").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test("the class link never reveals Galaxy or its price", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page, received } = await visit(browser, links.class);
  await choose(page, "Moon").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();

  expect(received.length).toBeGreaterThan(2);
  const everything = received.join() + (await page.content());
  for (const secret of ["Galaxy", '"amountMinor":2800', "€28", "Class parents"]) {
    expect(everything).not.toContain(secret);
  }
});

test("the secret leaves the address bar and scripts cannot read the session", async ({
  browser,
}) => {
  const { links } = await seedLeo();
  const { context, page } = await visit(browser, links.class);
  await expect(page).toHaveURL(`/g/${links.class.publicId}`);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  const [cookie] = await context.cookies();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
});

test("the guest page contacts no other site", async ({ browser, baseURL }) => {
  const { links } = await seedLeo();
  const { page, hosts } = await visit(browser, links.class);
  await choose(page, "Mars").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
});

/** Answers for every shop, and notes what the shop was told about its visitor. */
async function standInForShops(context: BrowserContext) {
  const referrers: (string | undefined)[] = [];
  await context.route(/^https:\/\/[\w.]*example\.(com|org|net)\//, async (route) => {
    referrers.push((await route.request().allHeaders()).referer);
    await route.fulfill({ contentType: "text/html", body: "<title>Shop</title>" });
  });
  return referrers;
}

test("a guest is asked once whether to reserve before leaving for a shop", async ({ browser }) => {
  const { links, wish } = await seedLeo();
  const { page, context } = await visit(browser, links.class);
  const referrers = await standInForShops(context);

  await holdEnter(shop(page, "example.com"));
  const question = page.getByText("Reserve “One space puzzle, Moon” first?");
  await expect(question).toBeFocused();
  await expectAccessible(page);
  const { commitments } = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  expect(commitments).toEqual([]);

  let opened = context.waitForEvent("page");
  await page.getByRole("link", { name: /^Just look at the shop/ }).click();
  const visited = await opened;
  await expect(visited).toHaveTitle("Shop");
  expect(visited.url()).toBe("https://www.example.com/puzzles/moon?colour=blue");
  expect(await visited.evaluate(() => window.opener)).toBeNull();
  await expect(heading(page, "One space puzzle")).toBeFocused();
  await expect(question).toHaveCount(0);

  opened = context.waitForEvent("page");
  await shop(page, "toys.example.org").click();
  await expect(await opened).toHaveTitle("Shop");
  await expect(choose(page, "Moon")).toBeVisible();
  expect(referrers).toEqual([undefined, undefined]);
});

test("whoever reserves before leaving still finds the shop", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page, context } = await visit(browser, links.class);
  await standInForShops(context);
  await expect(page.getByText("Prices were entered by the organiser.")).toBeVisible();

  await shop(page, "toys.example.org").click();
  await button(page, "I’ll get this").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(
    "One space puzzle, Moon is reserved for you. You still need to buy it.",
  );
  await expectAccessible(page);
  const opened = context.waitForEvent("page");
  await shop(page, "example.com").click();
  await expect(await opened).toHaveTitle("Shop");

  await button(page, "I bought it").click();
  await expect(page.getByText("You bought this")).toBeVisible();
  await expect(page.getByRole("link", { name: /^View shop/ })).toHaveCount(0);
});

test("Leo's own view looks the same before and after", async ({ browser }) => {
  const { links } = await seedLeo();
  const recipient = await visit(browser, links.leo);
  const before = await recipient.page.locator("main").innerHTML();
  await expectNothingToChoose(recipient.page);

  const parent = await visit(browser, links.class);
  await choose(parent.page, "Mars").click();
  await expect(parent.page.getByText("Reserved for you", { exact: true })).toBeVisible();

  await recipient.page.reload();
  await expect(recipient.page.getByRole("heading", { name: "One space puzzle" })).toBeVisible();
  expect(await recipient.page.locator("main").innerHTML()).toBe(before);
});

test("a lost answer is never shown as success, and checking again settles it", async ({
  browser,
}) => {
  const { links, wish } = await seedLeo();
  const { page } = await visit(browser, links.class);
  let lost = false;
  await page.route("**/api/guest/reservations", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch(); // The server completes it, but the guest never hears back.
    return route.abort();
  });
  // The page would also find out by itself at its next check. Block that, to cover the button.
  await page.route("**/api/guest/lists/**", (route) => route.abort());

  await choose(page, "Mars").click();
  await expect(page.getByText("Please don’t buy it yet.").first()).toBeVisible();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeHidden();
  await expectAccessible(page);

  await page.getByRole("article").getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  const { commitments } = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  expect(commitments).toHaveLength(1);
});

test("the page finds out by itself what happened to a lost answer", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  await page.route("**/api/guest/reservations", async (route) => {
    await route.fetch();
    return route.abort();
  });
  // Hold back its checks until the uncertain state has been seen.
  await page.route("**/api/guest/lists/**", (route) => route.abort());
  await choose(page, "Mars").click();
  await expect(page.getByText("Please don’t buy it yet.").first()).toBeVisible();

  await page.unroute("**/api/guest/lists/**");
  await returnToTab(page);
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();

  // Once that is settled, releasing the gift must not bring the old doubt back.
  await page.getByRole("button", { name: "I changed my mind" }).click();
  await page.getByRole("button", { name: "Yes, let it go" }).click();
  await expect(choose(page, "Mars")).toBeVisible();
  await expect(page.getByText("Please don’t buy it yet.")).toHaveCount(0);
});

test("a gift can be marked as bought, corrected and released", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  const grandma = await visit(browser, links.family);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await choose(page, "Mars").click();

  await button("I bought it").click();
  await expect(page.getByText("You bought this", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "One space puzzle" })).toBeFocused();
  await expect(button("I changed my mind")).toHaveCount(0);
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByText("You bought this", { exact: true })).toBeVisible();

  await button("I haven’t bought it after all").click();
  await button("I changed my mind").click();
  await expect(page.getByText("Let someone else choose this instead?")).toBeFocused();
  await expectAccessible(page);
  await button("Keep it").click();
  await expect(button("I changed my mind")).toBeFocused();

  await button("I changed my mind").click();
  await button("Yes, let it go").click();
  await expect(page.getByRole("status")).toHaveText(
    "This is no longer reserved for you. Someone else can choose it now.",
  );
  await expect(choose(page, "Mars")).toBeVisible();
  await returnToTab(grandma.page);
  await expect(choose(grandma.page, "Galaxy")).toBeVisible();
});

test("a gift can be managed after its link is turned off", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  await choose(page, "Mars").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  const { publicId } = links.class;
  await runMutation(internal.testing.setShare, { publicId, state: "revoked" });
  await page.reload();
  await page.getByRole("link", { name: "My gifts" }).click();

  await expect(page.getByRole("heading", { name: "My gifts" })).toBeVisible();
  await expect(page.getByText("Mars", { exact: true })).toBeVisible();
  await expect(page.getByText("€15", { exact: true })).toBeVisible();
  await expectAccessible(page);
  // Only the gift itself is left. Nothing here says whose list it was on.
  expect(await page.content()).not.toContain("Leo");

  let lost = false;
  await page.route("**/api/receipts/*/change", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  await page.getByRole("button", { name: "I bought it" }).click();
  await expect(page.getByText("We couldn’t confirm that change.").first()).toBeVisible();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("You bought this", { exact: true })).toBeVisible();
});

test("a gift remembers where to buy it, for as long as its list can be opened", async ({
  browser,
}) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  await choose(page, "Moon").click();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await page.goto("/my-gifts");
  await expect(page.getByText("From “Leo's birthday”")).toBeVisible();
  await expect(shop(page, "example.com")).toBeVisible();
  await expect(shop(page, "toys.example.org")).toBeVisible();
  await expectAccessible(page);

  await runMutation(internal.testing.setShare, {
    publicId: links.class.publicId,
    state: "revoked",
  });
  await page.reload();
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expect(shop(page, "example.com")).toHaveCount(0);
  await expect(page.getByText("Leo's birthday")).toHaveCount(0);
});

test("a browser without gifts is told where to look", async ({ page }) => {
  await page.goto("/my-gifts");
  await expect(page.getByRole("heading", { name: "No gifts in this browser" })).toBeVisible();
  await expectAccessible(page);
});

test("losing the race is explained", async ({ browser }) => {
  const { links } = await seedLeo();
  const parent = await visit(browser, links.class);
  // Her page would notice the reservation when it gets a translation, and at its next check. Block
  // both, so she can still try.
  const grandma = await visit(browser, links.family, (page) =>
    page.route("**/translation", (route) => route.abort()),
  );
  const version = `/api/guest/lists/${links.family.publicId}/version`;
  const unchanged = await (await grandma.context.request.get(version)).json();
  await grandma.page.route(`**${version}`, (route) => route.fulfill({ json: unchanged }));

  await choose(parent.page, "Mars").click();
  await expect(parent.page.getByText("Reserved for you", { exact: true })).toBeVisible();

  await choose(grandma.page, "Galaxy").click();
  const message = "Someone just reserved this. Nothing has been reserved for you.";
  await expect(grandma.page.getByRole("article").getByText(message)).toBeVisible();
  await expect(grandma.page.getByRole("button", { name: /^I’ll get this/ })).toHaveCount(0);
  // The idea still says what it was, because she was just reading it.
  await expect(grandma.page.getByText("Galaxy", { exact: true })).toBeVisible();
});

test("broken links say what to do next", async ({ page }) => {
  const { links } = await seedLeo();
  const { publicId } = links.class;

  await page.goto(`/g/${publicId}`);
  await expect(page.getByRole("heading", { name: "Open the full link again" })).toBeVisible();
  await expectAccessible(page);

  await page.goto("about:blank");
  await page.goto(`/g/${publicId}#${links.class.secret.slice(0, 20)}`);
  await expect(page.getByRole("heading", { name: "Open the full link again" })).toBeVisible();

  await page.goto("about:blank");
  await page.goto(`/g/${publicId}#${randomSecret()}`);
  await expect(page.getByRole("heading", { name: "This list isn’t available" })).toBeVisible();
});

test("a revoked link closes an open page", async ({ browser }) => {
  const { links } = await seedLeo();
  const { page } = await visit(browser, links.class);
  await runMutation(internal.testing.setShare, {
    publicId: links.class.publicId,
    state: "revoked",
  });
  await returnToTab(page);
  await expect(page.getByRole("heading", { name: "This list isn’t available" })).toBeVisible();
});
