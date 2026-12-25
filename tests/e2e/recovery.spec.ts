import { expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { addressOf, button, expectAccessible, heading, openAddress, returnToTab } from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const puzzle = (page: Page) => page.getByRole("article", { name: "One space puzzle" });
const chooseMars = (page: Page) => button(page, "I’ll get this: Mars");
const address = (page: Page) => page.getByLabel("Your private link");

/** Asks for a private link and returns its address. */
async function getLink(page: Page) {
  await button(page, "Get a private link").press("Enter");
  await expect(address(page)).toBeFocused();
  await expect(address(page)).toHaveValue(/\/my-gifts#.{43}$/);
  return address(page).inputValue();
}

test("a gift chosen inside another app can be managed in a real browser", async ({ browser }) => {
  const { links } = await seedLeo();
  const app = await openAddress(browser, addressOf(links.class));
  await chooseMars(app).click();
  await expect(puzzle(app)).toContainText("Reserved for you");
  const link = await getLink(app);
  await expect(puzzle(app)).toContainText(/It works once, until \w+day/);
  await expectAccessible(app);

  const laptop = await openAddress(browser, link);
  await expect(heading(laptop, "Continue here with your gift")).toBeVisible();
  await expectAccessible(laptop);
  await button(laptop, "Open my gift").press("Enter");
  await expect(heading(laptop, "My gifts")).toBeFocused();
  await expect(laptop.getByRole("status")).toHaveText("You can now manage this gift here too.");
  await expect(puzzle(laptop)).toContainText("Mars");
  expect(new URL(laptop.url()).hash).toBe("");
  // The private link is about the gift. It does not say whose list it is on.
  expect(await laptop.content()).not.toContain("Leo");
  await laptop.reload();
  await expect(puzzle(laptop)).toContainText("Reserved for you");

  const stranger = await openAddress(browser, link);
  await button(stranger, "Open my gift").press("Enter");
  await expect(heading(stranger, "This link doesn’t work any more")).toBeFocused();
  await expectAccessible(stranger);
  await stranger.getByRole("link", { name: "My gifts" }).click();
  await expect(heading(stranger, "No gifts in this browser")).toBeVisible();

  await button(laptop, "I changed my mind").click();
  await button(laptop, "Yes, let it go").click();
  await expect(laptop.getByText("This is no longer reserved for you.").first()).toBeVisible();
  await returnToTab(app);
  await expect(chooseMars(app)).toBeVisible();
});

test("a private link survives a lost answer", async ({ browser }) => {
  const { links } = await seedLeo();
  const app = await openAddress(browser, addressOf(links.class));
  await chooseMars(app).click();
  const link = await getLink(app);

  const laptop = await openAddress(browser, "/my-gifts");
  await expect(heading(laptop, "No gifts in this browser")).toBeVisible();
  let lost = false;
  await laptop.route("**/api/recovery/exchange", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  // In a tab that is already there, only the part after the # changes.
  await laptop.goto(link);
  await button(laptop, "Open my gift").press("Enter");
  await expect(laptop.getByText("We didn’t get an answer.").first()).toBeVisible();
  await expect(button(laptop, "Check again")).toBeFocused();
  await expectAccessible(laptop);
  await button(laptop, "Check again").press("Enter");
  await expect(puzzle(laptop)).toContainText("Reserved for you");
});

test("part of an address is not enough", async ({ page }) => {
  await page.goto("/my-gifts#abc");
  await button(page, "Open my gift").press("Enter");
  await expect(heading(page, "Open the full link again")).toBeFocused();
});

test("a pledge has a private link too, and there can be a new one", async ({ browser }) => {
  const { links } = await seedLeo(withTelescope);
  const page = await openAddress(browser, addressOf(links.family));
  await button(page, "I’ll chip in: A telescope fund").click();
  await page.getByLabel("Your part in EUR").fill("20");
  await button(page, "Pledge").click();

  let isOffline = true;
  await page.route("**/recovery", (route) => (isOffline ? route.abort() : route.continue()));
  await button(page, "Get a private link").press("Enter");
  await expect(page.getByText("We couldn’t create the link.")).toBeVisible();
  await expect(button(page, "Get a private link")).toBeFocused();
  isOffline = false;
  const first = await getLink(page);

  await button(page, "Get a new link").press("Enter");
  await expect(page.getByText("This is a new link.")).toBeVisible();
  await expect(button(page, "Get a new link")).toBeFocused();
  await expect(address(page)).not.toHaveValue(first);

  await page.evaluate(() => {
    const clipboard = { writeText: async (text: string) => void (document.title = text) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard });
  });
  await button(page, "Copy link").click();
  await expect(page.getByText("Copied. Paste it into a message.")).toBeVisible();
  expect(await page.title()).toBe(await address(page).inputValue());
});
