import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  button,
  expectAccessible,
  expectLoaded,
  heading,
  ideaRow,
  openIdea,
  openLeosList,
  shop,
  signIn,
  someone,
} from "./page.ts";

/** What a shop's page does for a form. Pasted lists of links are in paste.spec.ts. */

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const SHOP = "https://toys.example/products";
const ABOUT = "It comes in a box with a ribbon.";
const filled = (page: Page) =>
  page.getByText("Filled in. Please check it.", { exact: true });
const pictureOf = (within: Page | Locator, title: string) =>
  within.getByRole("img", { name: `Picture of ${title}`, exact: true });

/** The shop's first picture is wide and its second one is tall. */
const expectShape = async (picture: Locator, isWide: boolean) => {
  await expect(picture).toHaveAttribute("width", isWide ? "600" : "400");
  await expect(picture).toHaveAttribute("height", isWide ? "400" : "600");
};

test("a link is enough for a whole idea", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  const link = page.getByLabel("Link from a shop", { exact: true });
  await link.fill(`${SHOP}/space-rocket?utm_source=chat`);
  await expect(filled(page)).toBeVisible({ timeout: 15_000 });
  const title = "Space rocket, from the shop";
  await expect(page.getByLabel("What is it?")).toHaveValue(title);
  await expect(page.getByLabel("Anything else to know?")).toHaveValue(ABOUT);
  await expect(page.getByLabel("Price in EUR")).toHaveValue("19.99");
  const picture = pictureOf(page.locator("form"), title);
  await expectShape(picture, true);
  await expectLoaded(picture);
  await expectAccessible(page);

  // The shop has two, and after the last one comes the first one again.
  await button(page, "Next one").click();
  await expectShape(picture, false);
  await button(page, "Next one").click();
  await expectShape(picture, true);

  await button(page, "Save").click();
  const row = ideaRow(page, title);
  await expect(row).toContainText("€19.99");
  await expectLoaded(row.locator("img"));
  await openIdea(page, title);
  await expect(link).toHaveValue(`${SHOP}/space-rocket`);
  await expect(page.getByText(/^Seen on \w+ \d+, \d{4}$/)).toBeVisible();
});

test("what was typed first stays, and some pages say less", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill("A rocket");
  await page.getByLabel("Anything else to know?").fill("The red one.");
  const link = page.getByLabel("Link from a shop", { exact: true });
  await link.fill(`${SHOP}/plain-rocket-sizes`);
  await expect(
    page.getByText(/^Filled in\..* This is the lowest price\./),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("What is it?")).toHaveValue("A rocket");
  await expect(page.getByLabel("Anything else to know?")).toHaveValue("The red one.");
  await expect(page.getByLabel("Price in EUR")).toHaveValue("19.99");
  await expect(page.getByLabel("Add a picture")).toBeVisible();
  await expect(button(page, "Next one")).toHaveCount(0);

  // A shop that wants to be left alone is never asked.
  await link.fill("https://www.ebay.de/itm/123456789");
  await expect(page.getByText("We can’t look at this shop’s pages.")).toBeVisible();
  await expect(button(page, "Fill in from the shop")).toHaveCount(0);
  await link.fill(`${SHOP}/rocket-forbidden`);
  await expect(page.getByText("We couldn’t read the shop’s page.")).toBeVisible();
  await expectAccessible(page);

  // Typed letter by letter, it is only looked at once the link is complete.
  await link.fill("");
  await link.pressSequentially(`${SHOP}/preview-rocket`);
  await expect(filled(page)).toHaveCount(0);
  await link.blur();
  await expect(filled(page)).toBeVisible({ timeout: 15_000 });
  await expectShape(pictureOf(page.locator("form"), "A rocket"), true);
});

test("a link that was saved already is only looked at when asked", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill("A rocket");
  const link = page.getByLabel("Link from a shop", { exact: true });
  await link.fill(`${SHOP}/rocket-gone`);
  await expect(page.getByText("We couldn’t read the shop’s page.")).toBeVisible();
  await link.fill(`${SHOP}/slow-rocket`);
  // Nobody has to wait for a slow shop.
  await expect(page.getByText("Looking at the shop’s page…")).toBeVisible();
  await button(page, "Save").click();
  await expect(ideaRow(page, "A rocket")).toContainText("toys.example");

  await openIdea(page, "A rocket");
  await link.focus();
  await link.blur();
  await expect(page.getByText("Looking at the shop’s page…")).toHaveCount(0);
  await button(page, "Fill in from the shop").click();
  await expect(page.getByText("Looking at the shop’s page…")).toBeVisible();
  await expect(filled(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Price in EUR")).toHaveValue("19.99");
});

test("an idea that is there already gets what a new link says", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill("A wooden train");
  await button(page, "Save").click();
  await openIdea(page, "A wooden train");
  const link = page.getByLabel("Link from a shop", { exact: true });
  await link.fill("https://www.amazon.de/Wooden-Train/dp/B000000000/ref=sr_1_4?keywords=train");
  await expect(filled(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("What is it?")).toHaveValue("A wooden train");
  await expect(page.getByLabel("Anything else to know?")).toHaveValue(ABOUT);
  await expect(page.getByLabel("Price in EUR")).toHaveValue("19.99");
  await expectShape(pictureOf(page.locator("form"), "A wooden train"), true);
  await button(page, "Save").click();
  const row = ideaRow(page, "A wooden train");
  await expect(row).toContainText("€19.99");
  await expectLoaded(row.locator("img"));
});

test("a private idea is filled in as well", async ({ page }) => {
  await page.goto("/private");
  await signIn(page, someone());
  await page.getByRole("link", { name: "Save an idea" }).click();
  await page.getByLabel("Who is it for?").fill("Anna");
  await page.getByLabel("Link from a shop").fill(`${SHOP}/silver-ring`);
  await expect(filled(page)).toBeVisible({ timeout: 15_000 });
  const title = "Silver ring, from the shop";
  await expectShape(pictureOf(page.locator("form"), title), true);
  await expect(page.getByLabel("Price or budget")).toHaveValue("19.99");
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Private ideas")).toBeFocused();
  const ring = page.getByRole("article", { name: title });
  await expect(ring).toContainText("€19.99");
  await expect(shop(ring, "toys.example")).toHaveAttribute("href", `${SHOP}/silver-ring`);
  await expectLoaded(ring.locator("img"));
});
