import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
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
  page.getByText("Filled in. Please check it. Everyone reads it in their own language.", {
    exact: true,
  });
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

/** A jacket in two sizes. Its page goes on telling machines about the one it was opened with. */
const JACKET = "https://clothes.example/jacket-forbidden?size=";
const jacketPage = `<!doctype html><title>A jacket</title>
  <button onclick="history.pushState({}, '', '?size=122')">Larger</button>
  <meta property="og:title" content="Jacket &amp; hood">
  <script type="application/ld+json">{"@type": "Organization", "name": "Clothes"}</script>
  <script type="application/ld+json">${JSON.stringify({
    "@type": "Product",
    name: "Jacket & hood",
    description: ABOUT,
    image: ["/picture-wide.png", "/picture-tall.png"],
    offers: { "@type": "Offer", url: `${JACKET}116`, price: "55.39", priceCurrency: "EUR" },
  })}</script>`;

/** Opens a page of the shop, presses our button there, and returns the tab that it opens. */
async function pressShopButton(context: BrowserContext, code: string, isLarger = false) {
  const shopPage = await context.newPage();
  await shopPage.route("https://clothes.example/**", (route) =>
    route.fulfill({ contentType: "text/html", body: jacketPage }),
  );
  await shopPage.goto(`${JACKET}116`);
  if (isLarger) await button(shopPage, "Larger").click();
  const opened = context.waitForEvent("page");
  // Nobody can press a bookmark in a test, but this is what the browser does then.
  await shopPage.evaluate(decodeURIComponent(code.replace(/^javascript:/, "")));
  return opened;
}
const shopButton = (page: Page) => page.getByRole("link", { name: "Add to wishlist", exact: true });

test("a button in the browser brings what we can't read ourselves", async ({ page, context }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill("A jacket");
  await page.getByLabel("Link from a shop", { exact: true }).fill(`${JACKET}116`);
  await expect(page.getByText("We couldn’t read the shop’s page.")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Save").click();
  await openIdea(page, "A jacket");
  await button(page, "Fill in from the shop").click();
  await page.getByRole("link", { name: "Use a button in your browser" }).click();
  await expect(heading(page, "Your account")).toBeFocused();
  await shopButton(page).click();
  await expect(page.getByText("It only works from your bookmarks. Drag it there.")).toBeVisible();
  await expectAccessible(page);
  const code = (await shopButton(page).getAttribute("href"))!;

  const tab = await pressShopButton(context, code);
  await expect(heading(tab, "Which list is it for?")).toBeVisible();
  await expect(tab.getByText("From clothes.example")).toBeVisible();
  expect(new URL(tab.url()).hash).toBe("");
  await expectAccessible(tab);
  // The list has an idea with this link, so there is no second one.
  await tab.getByRole("link", { name: "Leo's birthday", exact: true }).click();
  await expect(heading(tab, "Change anything you like")).toBeVisible();
  await expect(filled(tab)).toBeVisible({ timeout: 15_000 });
  await expect(tab.getByLabel("What is it?")).toHaveValue("A jacket");
  await expect(tab.getByLabel("Anything else to know?")).toHaveValue(ABOUT);
  await expect(tab.getByLabel("Price in EUR")).toHaveValue("55.39");
  const picture = pictureOf(tab.locator("form"), "A jacket");
  await expectShape(picture, true);
  await button(tab, "Next one").click();
  await expectShape(picture, false);
  await button(tab, "Save").click();
  const row = ideaRow(tab, "A jacket");
  await expect(row).toContainText("€55.39");
  await expectLoaded(row.locator("img"));
  // We have not seen it there ourselves.
  await openIdea(tab, "A jacket");
  await expect(tab.getByText(/^Seen on/)).toHaveCount(0);
});

test("what the button brings waits for the sign-in, and has no wrong price", async ({
  browser,
  page,
}) => {
  const { owner } = await openLeosList(page);
  await page.goto("/account");
  const code = (await shopButton(page).getAttribute("href"))!;
  // They picked another size there, and only the address has changed.
  const tab = await pressShopButton(await browser.newContext(), code, true);
  await signIn(tab, owner);
  await expect(heading(tab, "Which list is it for?")).toBeVisible();
  await tab.getByRole("link", { name: "Leo's birthday", exact: true }).click();
  await expect(heading(tab, "What would Leo like?")).toBeVisible();
  await expect(
    tab.getByText(/^Filled in\..* may still be the one for another size or colour\./),
  ).toBeVisible({ timeout: 15_000 });
  await expect(tab.getByLabel("What is it?")).toHaveValue("Jacket & hood");
  await expect(tab.getByLabel("Price in EUR")).toHaveValue("");
  await expect(tab.getByLabel("Link from a shop", { exact: true })).toHaveValue(`${JACKET}122`);
  await expectShape(pictureOf(tab.locator("form"), "Jacket & hood"), true);
  await expectAccessible(tab);

  // Whoever signs in here next finds nothing of it.
  await button(tab, "Sign out").click();
  await tab.goto("/save");
  await signIn(tab, someone());
  await expect(tab.getByRole("alert")).toContainText("We can’t use this link.");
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
