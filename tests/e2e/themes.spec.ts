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

/** What a phone colours its own bar above the page with, beside the colour it should match. */
const bar = (page: Page, colour: "canvas" | "paper") =>
  page.evaluate((name) => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
    return [meta.content, getComputedStyle(document.body).getPropertyValue(`--color-${name}`)];
  }, colour);

async function choose(page: Page, name: string) {
  await page.getByRole("link", { name: "Edit list details" }).click();
  await look(page, name).check();
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Leo's birthday")).toBeVisible();
}

for (const name of ["Warm", "Bright"]) {
  test(`the ${name.toLowerCase()} look is on every page about the list, and on no other`, async ({
    page,
    browser,
  }) => {
    await openLeosList(page);
    const own = await background(page);
    await page.getByRole("link", { name: "Edit list details" }).click();
    await expect(look(page, "Calm")).toBeChecked();
    // Trying one out shows it right away, and leaving without saving brings the old one back.
    await look(page, name).check();
    await expect.poll(() => background(page)).not.toBe(own);
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(heading(page, "Leo's birthday")).toBeVisible();
    expect(await background(page)).toBe(own);
    await choose(page, name);
    const address = await createLink(page, "Class parents", ["Mars", "Moon"]);

    const guest = await openAddress(browser, address);
    await expect(heading(guest, "Leo's birthday")).toBeVisible();
    const chosen = await background(guest);
    expect(chosen).not.toBe(own);
    const [above, paper] = await bar(guest, "paper");
    expect(above).toBe(paper);
    await expectAccessible(guest);
    await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
    await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
    await expectAccessible(guest);

    // The organiser sees the same, also right after a reload.
    expect(await background(page)).toBe(chosen);
    await page.reload();
    await expect(heading(page, "Class parents")).toBeVisible();
    await expect.poll(() => background(page)).toBe(chosen);
    const [top, canvas] = await bar(page, "canvas");
    expect(top).toBe(canvas);
    await expectAccessible(page);
    await page.getByRole("link", { name: "Wishlist" }).click();
    await expect(heading(page, "My lists")).toBeVisible();
    expect(await background(page)).toBe(own);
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
