import { expect, type Page, test } from "@playwright/test";
import {
  button,
  createLink,
  expectAccessible,
  heading,
  openAddress,
  openLeosList,
  returnToTab,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const look = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
/** The colour behind the whole page. */
const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function choose(page: Page, name: string) {
  await page.getByRole("link", { name: "Edit list details" }).click();
  await look(page, name).check();
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Leo's birthday")).toBeVisible();
}

for (const name of ["Warm", "Bright"]) {
  test(`the ${name.toLowerCase()} look reaches guests, and not our own pages`, async ({
    page,
    browser,
  }) => {
    await openLeosList(page);
    const own = await background(page);
    await page.getByRole("link", { name: "Edit list details" }).click();
    await expect(look(page, "Calm")).toBeChecked();
    await page.goBack();
    await choose(page, name);
    const address = await createLink(page, "Class parents", ["Mars", "Moon"]);

    const guest = await openAddress(browser, address);
    await expect(heading(guest, "Leo's birthday")).toBeVisible();
    const chosen = await background(guest);
    expect(chosen).not.toBe(own);
    await expectAccessible(guest);
    await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
    await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
    await expectAccessible(guest);

    // What the organiser checks before sharing looks like what guests get.
    await page.getByRole("link", { name: "Change this link" }).click();
    await button(page, "Preview").click();
    await expect(button(page, "Save")).toBeVisible();
    expect(await background(page)).toBe(own);
    const preview = page.locator("[data-theme]");
    await expect(preview).toHaveCSS("background-color", chosen);
    await expectAccessible(page);
  });
}

test("a page that is already open gets the new look, and loses it with the list", async ({
  page,
  browser,
}) => {
  const { listId } = await openLeosList(page);
  const own = await background(page);
  const address = await createLink(page, "Neighbours", ["Mars"]);
  const guest = await openAddress(browser, address);
  await expect(heading(guest, "Leo's birthday")).toBeVisible();
  expect(await background(guest)).toBe(own);

  await page.goto(`/lists/${listId}`);
  await choose(page, "Warm");
  await returnToTab(guest);
  await expect.poll(() => background(guest)).not.toBe(own);

  await page.getByRole("link", { name: "Neighbours", exact: true }).click();
  await button(page, "Turn off this link").click();
  await button(page, "Yes, turn it off").click();
  await expect(page.getByText("This link is turned off")).toBeVisible();
  await returnToTab(guest);
  await expect.poll(() => background(guest)).toBe(own);
});
