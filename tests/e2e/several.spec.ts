import { type Browser, expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { withSocks } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  returnToTab,
  save,
  signIn,
} from "./page.ts";

/** An idea that several people can get, each one of their own. */

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const SOCKS = "Warm socks";
const socks = (page: Page) => page.getByRole("article", { name: SOCKS });
const choose = (page: Page) => button(page, `I’ll get this: ${SOCKS}`);

const visit = async (browser: Browser, link: Parameters<typeof addressOf>[0]) => {
  const page = await openAddress(browser, addressOf(link));
  await expect(heading(page, SOCKS)).toBeVisible();
  return page;
};

test("an idea stays open until enough people have it", async ({ page, browser }) => {
  const { listId, owner, links } = await seedLeo(withSocks(1));
  const maria = await visit(browser, links.family);
  await expect(socks(maria)).not.toContainText("wanted");

  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await openIdea(page, SOCKS);
  await page.getByLabel("How many?").selectOption("2");
  await expect(page.getByText("Each one from somebody else.")).toBeVisible();
  await expectAccessible(page);
  await save(page);
  await expect(ideaRow(page, SOCKS)).toContainText("Wanted 2 times");

  await returnToTab(maria);
  await expect(socks(maria)).toContainText("2 still wanted");
  await expectAccessible(maria);
  await choose(maria).click();
  await expect(maria.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expectAccessible(maria);

  const grandma = await visit(browser, links.class);
  await expect(socks(grandma)).toContainText("1 still wanted");
  const late = await visit(browser, links.family);
  await choose(grandma).click();
  await expect(grandma.getByText("Reserved for you", { exact: true })).toBeVisible();
  await returnToTab(late);
  await expect(late.getByText("Someone has this covered.")).toBeVisible();
  await expect(choose(late)).toHaveCount(0);

  // The organiser learns about it only on the page that warns first.
  await expect(ideaRow(page, SOCKS)).not.toContainText(/taken|of 2/);
  await page.getByRole("link", { name: "See what was chosen" }).click();
  await button(page, "Show it").click();
  await expect(page.getByText("2 of 2 taken")).toBeVisible();
  const free = page.getByRole("button", { name: /^Make it available again/ });
  await expect(free).toHaveCount(2);
  await expectAccessible(page);
  await free.first().click();
  await button(page, "Yes, make it available").click();
  await expect(page.getByText("1 of 2 taken")).toBeVisible();
  await returnToTab(late);
  await expect(choose(late)).toBeVisible();
});

test("some things can't be had too often", async ({ browser }) => {
  const { links } = await seedLeo(withSocks("any"));
  for (const link of [links.family, links.class, links.family]) {
    const guest = await visit(browser, link);
    await expect(socks(guest)).toContainText("More than one is welcome");
    await choose(guest).click();
    await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  }
  // The person themselves learns nothing about how many are still wanted.
  const leo = await visit(browser, links.leo);
  await expect(socks(leo)).not.toContainText(/wanted|welcome/);
});
