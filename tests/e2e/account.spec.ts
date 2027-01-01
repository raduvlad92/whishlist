import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { deleteAccount, guestWishes, openLink, seedLeo } from "../backend.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  openAddress,
  openLeosList,
  signIn,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function openAccount(page: Page) {
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(heading(page, "Your account")).toBeFocused();
}

test("an organiser downloads what they entered, without a spoiler", async ({ page }) => {
  const { links } = await openLeosList(page, ["Kite"]);
  const guest = await openLink(links.class);
  const { id, options, view } = guestWishes(guest.list)[0]!;
  await guest.reserve(id, options[0]!.id, view);
  await openAccount(page);
  await expectAccessible(page);

  const started = page.waitForEvent("download");
  await button(page, "Download my data").press("Enter");
  const file = await started;
  expect(file.suggestedFilename()).toMatch(/^wishlist-20\d\d-\d\d-\d\d\.json$/);
  const data = page.getByRole("region", { name: "Your data" });
  await expect(data.getByRole("status")).toHaveText(
    `The file ${file.suggestedFilename()} is among your downloads.`,
  );
  await expect(button(page, "Download my data")).toBeFocused();
  await expectAccessible(page);

  const text = await readFile(await file.path(), "utf8");
  const saved = JSON.parse(text);
  expect(Object.keys(saved)).toEqual([
    "about",
    "savedAt",
    "memberSince",
    "people",
    "lists",
    "privateIdeas",
  ]);
  expect(saved.about).toContain("What guests chose is not in here");
  expect(saved.lists).toHaveLength(1);
  expect(saved.lists[0].ideas.map(({ title }: { title: string }) => title)).toEqual([
    "One space puzzle",
    "Kite",
  ]);
  expect(text).not.toMatch(/reserved/i);
  for (const { publicId } of Object.values(links)) expect(text).not.toContain(publicId);

  await page.getByRole("link", { name: "My lists" }).click();
  await expect(heading(page, "My lists")).toBeFocused();
});

test("an organiser deletes their account after confirming who they are", async ({
  browser,
  page,
}) => {
  const { links, listId } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await button(guest, "I’ll get this: Mars").click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  const otherTab = await page.context().newPage();
  await otherTab.goto(`/lists/${listId}`);
  await expect(heading(otherTab, "Leo's birthday")).toBeVisible();

  await openAccount(page);
  await button(page, "Delete my account").press("Enter");
  await expect(page.getByText("Delete your account for good?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Keep my account").press("Enter");
  await expect(button(page, "Delete my account")).toBeFocused();

  // They signed in long ago, and don't confirm that it is them.
  await page.evaluate(() => {
    localStorage.setItem("local-sign-in-time", "0");
    sessionStorage.setItem("local-refuses", "yes");
  });
  await button(page, "Delete my account").press("Enter");
  await button(page, "Yes, delete everything").press("Enter");
  await expect(page.getByRole("alert")).toContainText("Nothing was deleted");
  await expect(button(page, "Delete my account")).toBeFocused();
  await expectAccessible(page);
  await guest.reload();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();

  await page.evaluate(() => sessionStorage.removeItem("local-refuses"));
  await button(page, "Delete my account").press("Enter");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await button(page, "Yes, delete everything").press("Enter");
  await expect(heading(page, "Your account is deleted")).toBeFocused();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expectAccessible(page);

  const late = await openAddress(browser, addressOf(links.class));
  await expect(heading(late, "This list isn’t available")).toBeVisible();
  await guest.goto("/my-gifts");
  await expect(guest.getByText("One space puzzle")).toHaveCount(0);

  // A page that was still open says so, instead of going blank.
  await expect(heading(otherTab, "This page can’t be shown")).toBeVisible();
  await expectAccessible(otherTab);
  await button(otherTab, "Load again").click();
  await expect(heading(otherTab, "Sign in")).toBeVisible();

  await page.getByRole("link", { name: "Back to the start page" }).click();
  await expect(page.getByLabel("Who is it for?")).toBeVisible();
});

test("somebody whose sign-in was not deleted finishes that the next time", async ({ page }) => {
  const { owner } = await seedLeo();
  expect(await deleteAccount(owner)).toBe(true);
  await page.goto("/lists");
  await signIn(page, owner);
  await expect(heading(page, "One step is left")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Delete my email address").press("Enter");
  await expect(heading(page, "Your account is deleted")).toBeFocused();
});

test("nobody gets to the end of an account that still exists", async ({ page }) => {
  await openLeosList(page);
  await page.goto("/account/deleted");
  await expect(heading(page, "Your account")).toBeVisible();
});
