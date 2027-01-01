import { type Browser, expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import {
  addressOf,
  button,
  createLink,
  expectAccessible,
  heading,
  openAddress,
  openLeosList,
  openPreview,
  publishLink,
  showOptions,
  signIn,
  startSharing,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

/** A visitor whose browser is set to a language. */
async function visitor(browser: Browser, locale: string) {
  return (await browser.newContext({ locale })).newPage();
}
/** By its options, because its name is in the language of the page. */
const picker = (page: Page) => page.locator("select", { hasText: "Română" }).last();
const speaks = (page: Page, language: string) =>
  expect(page.locator("html")).toHaveAttribute("lang", language);

test("a Romanian guest reserves something from a list in euros", async ({ browser }) => {
  const { links } = await seedLeo();
  const guest = await visitor(browser, "ro-RO");
  await guest.goto(addressOf(links.class));
  await speaks(guest, "ro");
  await expect(guest.getByText("15 EUR")).toBeVisible();
  // What the organiser wrote is translated as well, here by scripts/translator.mjs.
  await guest.getByRole("button", { name: "Îl dăruiesc eu: Mars (ro)" }).click();
  await expect(guest.getByText("Rezervat pentru tine", { exact: true })).toBeVisible();
  await expect(guest.getByRole("status")).toHaveText(
    "Ai rezervat: One space puzzle (ro), Mars (ro). Mai trebuie să îl cumperi.",
  );
  await expectAccessible(guest);

  // The same amount, option and state in another language.
  await picker(guest).focus();
  await picker(guest).selectOption("Italiano");
  await expect(guest.getByText("L’hai prenotato tu", { exact: true })).toBeVisible();
  await expect(guest.getByText(/^15\s€$/)).toBeVisible();
  await expect(guest.getByText("Any of these would make his day. (it)")).toBeVisible();
  await expect(picker(guest)).toBeFocused();
  await expect(guest).toHaveTitle("Una lista di idee regalo");
  await expectAccessible(guest);

  await guest.goto("/my-gifts");
  await speaks(guest, "it");
  await expect(guest).toHaveTitle("I miei regali");
  await expect(heading(guest, "One space puzzle (it)")).toBeVisible();
});

test("changing the language keeps what was typed", async ({ page }) => {
  const { listId } = await openLeosList(page);
  await page.goto(`/lists/${listId}/wishes/new`);
  await page.getByLabel("What is it?").fill("A telescope");
  await page.getByLabel("Price in EUR").fill("12.50");
  await picker(page).selectOption("Deutsch");
  await expect(heading(page, "Was wünscht sich Leo?")).toBeVisible();
  await expect(page).toHaveTitle("Was wünscht sich Leo? · Wishlist");
  await expect(page.getByLabel("Was ist es?")).toHaveValue("A telescope");
  await button(page, "Speichern").click();
  // The names of parts of the page are German now, too.
  const telescope = page.getByRole("link", { name: "A telescope (de)", exact: true });
  await expect(telescope).toBeVisible();

  await page.reload();
  await speaks(page, "de");
  await telescope.click();
  await expect(page.getByLabel("Was ist es?")).toHaveValue("A telescope");
  await expect(page.getByLabel("Preis in EUR")).toHaveValue("12,50");
});

test("a link has a language, unless whoever opens it chose one", async ({ page, browser }) => {
  await openLeosList(page);
  await startSharing(page);
  await showOptions(page);
  await page.getByLabel("Name of the link").fill("Nonna");
  await page.getByLabel("Language of the page").selectOption("Italiano");
  await openPreview(page);
  await expect(page.getByText("Language of the page: Italiano")).toBeVisible();
  await publishLink(page);
  await expect(heading(page, "Nonna")).toBeVisible();
  await expect(page.getByText("Language of the page: Italiano")).toBeVisible();
  const field = page.getByLabel("Address of the link");
  await expect(field).toHaveValue(/\/g\/[\w-]+\?l=it#.{43}$/);

  // This browser prefers English.
  const guest = await openAddress(browser, await field.inputValue());
  await expect(guest).toHaveURL(/\/g\/[\w-]+$/);
  await expect(guest.getByRole("button", { name: "Lo regalo io: Moon" })).toBeVisible();
  await speaks(guest, "it");
  await guest.goto("/my-gifts");
  await speaks(guest, "it");
  await guest.goBack();
  await picker(guest).selectOption("Deutsch");
  await expect(
    guest.getByRole("button", { name: "Das schenke ich: Moon" }),
  ).toBeVisible();
  await guest.reload();
  await expect(
    guest.getByRole("button", { name: "Das schenke ich: Moon" }),
  ).toBeVisible();
});

test("a link without a language takes that of the browser", async ({ page, browser }) => {
  await openLeosList(page);
  const address = await createLink(page, "Neighbours", ["Moon"]);
  const guest = await visitor(browser, "de-AT");
  await guest.goto(address);
  await expect(
    guest.getByRole("button", { name: "Das schenke ich: One space puzzle" }),
  ).toBeVisible();
  const other = await visitor(browser, "pl-PL");
  await other.goto(address);
  await expect(
    other.getByRole("button", { name: "I’ll get this: One space puzzle" }),
  ).toBeVisible();
});

test("chats show a link in the language of the organiser", async ({ page, request }) => {
  await openLeosList(page);
  const address = await createLink(page, "Neighbours", ["Moon"]);
  expect(await (await request.get(address)).text()).toContain(
    "<title>A list of gift ideas</title>",
  );

  await picker(page).selectOption("Deutsch");
  const field = page.getByLabel("Adresse des Links");
  await expect(field).toHaveValue(address.replace("#", "?l=de#"));
  const text = await (await request.get(await field.inputValue())).text();
  expect(text).toContain('<html lang="de">');
  expect(text).toContain('<meta property="og:title" content="Eine Liste mit Geschenkideen" />');
});

for (const locale of ["de-DE", "es-ES", "fr-FR", "it-IT", "nl-NL", "ro-RO"]) {
  test(`every screen has room for ${locale}`, async ({ browser }, { project }) => {
    test.skip(project.name !== "small-phone", "The narrowest screen decides.");
    test.slow();
    const { listId, owner, links } = await seedLeo();
    const page = await visitor(browser, locale);
    await page.goto("/lists");
    await signIn(page, owner);
    const list = `/lists/${listId}`;
    const screens = ["", "/edit", "/links/new", "/wishes/new", "/order", "/copy"];
    const own = ["/lists", "/lists/new", "/lists/archive", "/private", "/private/new"];
    for (const path of [...own, ...screens.map((screen) => list + screen)]) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.locator("h1")).toBeVisible();
        await speaks(page, locale.slice(0, 2));
        await expectAccessible(page);
      });
    }
    await page.goto(list);
    await page.locator(`a[href^="${list}/links/"]`, { hasText: "Family" }).click();
    await expect(heading(page, "Family")).toBeVisible();
    await expectAccessible(page);

    const guest = await visitor(browser, locale);
    await guest.goto(addressOf(links.family));
    await guest.getByRole("button", { name: /: Moon/ }).click();
    await expect(guest.locator("h2:focus, h3:focus")).toBeVisible();
    await expectAccessible(guest);
  });
}
