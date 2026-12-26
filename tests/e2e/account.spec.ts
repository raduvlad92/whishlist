import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { guestWishes, openLink } from "../backend.ts";
import { button, expectAccessible, heading, openLeosList } from "./page.ts";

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
  await expect(page.getByRole("status")).toHaveText(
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
