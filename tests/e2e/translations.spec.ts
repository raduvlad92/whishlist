import { type Browser, expect, type Page, test } from "@playwright/test";
import { leo } from "../fixtures/leo.ts";
import { seedLeo } from "../backend.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openLeosList,
  quickAdd,
  save,
  signIn,
  someone,
} from "./page.ts";

// Here scripts/translator.mjs translates. A text says which language it is in, unless it is English.

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function visitor(browser: Browser, locale: string) {
  return (await browser.newContext({ locale })).newPage();
}
const withTitles = (...titles: string[]) =>
  seedLeo({
    isEnglish: false,
    wishes: titles.map((title) => ({ ...leo.wishes[0]!, title })),
  });
/** By its options, because its name is in the language of the page. */
const picker = (page: Page) => page.locator("select", { hasText: "Română" }).last();

test("everyone reads a list in their own language, and can see the original", async ({ browser }) => {
  const { links } = await withTitles("Puzzle mit Sternen (de)");
  const guest = await visitor(browser, "es-ES");
  await guest.goto(addressOf(links.family));
  await expect(heading(guest, "Puzzle mit Sternen (es)")).toBeVisible();
  await expect(guest.getByText("Any of these would make his day. (es)")).toBeVisible();
  await expect(guest.getByText("Traducido automáticamente.")).toBeVisible();
  // What the list is called and its greeting stay the way they were written.
  await expect(heading(guest, "Leo's birthday")).toBeVisible();
  await expectAccessible(guest);

  await button(guest, "Ver original").click();
  await expect(heading(guest, "Puzzle mit Sternen (de)")).toBeVisible();
  await expect(guest.getByText("Any of these would make his day.", { exact: true })).toBeVisible();
  await button(guest, "Ver traducción").click();
  await expect(heading(guest, "Puzzle mit Sternen (es)")).toBeVisible();

  const reader = await visitor(browser, "de-DE");
  await reader.goto(addressOf(links.family));
  // This one was German already, and only the note was not.
  await expect(reader.getByText("Any of these would make his day. (de)")).toBeVisible();
  await expect(heading(reader, "Puzzle mit Sternen (de)")).toBeVisible();
});

test("another language is there at once if somebody has read it before", async ({ browser }) => {
  const { links } = await withTitles("Slow puzzle (de)");
  const first = await visitor(browser, "nl-NL");
  await first.goto(addressOf(links.family));
  // Until then there is the original, and a word about what is going on.
  await expect(heading(first, "Slow puzzle (de)")).toBeVisible();
  await expect(first.getByText("Wordt vertaald…")).toBeVisible();
  await expect(heading(first, "Slow puzzle (nl)")).toBeVisible();
  await expect(first.getByText("Wordt vertaald…")).toBeHidden();

  const second = await visitor(browser, "nl-NL");
  await second.goto(addressOf(links.family));
  await expect(heading(second, "Slow puzzle (nl)")).toBeVisible({ timeout: 3_000 });
});

test("a translation that does not get through locks nothing, and comes later", async ({
  browser,
}) => {
  const { links } = await withTitles("Slow puzzle (de)");
  const guest = await visitor(browser, "nl-NL");
  await guest.goto(addressOf(links.family));
  await expect(heading(guest, "Slow puzzle (de)")).toBeVisible();
  const list = /\/api\/guest\/lists\/[^/]+$/;
  await guest.route(list, (route) => route.abort());
  await guest.waitForRequest(list);
  await expect(guest.getByText("Wordt vertaald…")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Dit geef ik: Mars" })).toBeEnabled();
  await expect(button(guest, "Opnieuw controleren")).toHaveCount(0);

  await guest.unroute(list);
  await expect(heading(guest, "Slow puzzle (nl)")).toBeVisible({ timeout: 10_000 });
});

test("the one it is for sees the same before and after, translated as well", async ({
  browser,
}) => {
  const { links } = await withTitles("Puzzle mit Sternen (de)");
  const leosPage = await visitor(browser, "nl-NL");
  await leosPage.goto(addressOf(links.leo));
  await expect(heading(leosPage, "Puzzle mit Sternen (nl)")).toBeVisible();
  await expect(leosPage.getByText("Wordt vertaald…")).toHaveCount(0);
  const before = await leosPage.locator("main").innerHTML();

  // Another guest has it translated into one more language, and chooses something.
  const guest = await visitor(browser, "ro-RO");
  await guest.goto(addressOf(links.class));
  await guest.getByRole("button", { name: "Îl dăruiesc eu: Mars (ro)" }).click();
  await expect(guest.getByText("Rezervat pentru tine", { exact: true })).toBeVisible();

  await leosPage.reload();
  await expect(heading(leosPage, "Puzzle mit Sternen (nl)")).toBeVisible();
  expect(await leosPage.locator("main").innerHTML()).toBe(before);
});

test("a page follows when somebody picks another language", async ({ browser }) => {
  const { links } = await withTitles("Puzzle mit Sternen (de)");
  const guest = await visitor(browser, "en-GB");
  await guest.goto(addressOf(links.class));
  await expect(heading(guest, "Puzzle mit Sternen")).toBeVisible();
  await picker(guest).selectOption("Français");
  await expect(heading(guest, "Puzzle mit Sternen (fr)")).toBeVisible();
  await guest.reload();
  await expect(heading(guest, "Puzzle mit Sternen (fr)")).toBeVisible();
  await expect(guest.locator("html")).toHaveAttribute("lang", "fr");
});

test("what can't be translated is there as it was written", async ({ browser }) => {
  const { links } = await withTitles("Untranslatable puzzle (de)", "Puzzle mit Sternen (de)");
  const guest = await visitor(browser, "it-IT");
  await guest.goto(addressOf(links.family));
  await expect(heading(guest, "Puzzle mit Sternen (it)")).toBeVisible();
  await expect(heading(guest, "Untranslatable puzzle (de)")).toBeVisible();
  await guest.getByRole("button", { name: "Lo regalo io: Mars (it)" }).first().click();
  await expect(guest.getByText("L’hai prenotato tu", { exact: true })).toBeVisible();
});

test("organisers read their ideas translated, and edit what was written", async ({ page }) => {
  await openLeosList(page);
  await quickAdd(page).fill("Ein roter Ball (de)");
  await quickAdd(page).press("Enter");
  await expect(ideaRow(page, "Ein roter Ball")).toBeVisible();
  await expect(page.getByText("Translated automatically.")).toBeVisible();
  await expectAccessible(page);

  await ideaRow(page, "Ein roter Ball").getByRole("link").click();
  const title = page.getByLabel("What is it?");
  await expect(title).toHaveValue("Ein roter Ball (de)");
  await expect(page.getByText("Shown to you as “Ein roter Ball”.")).toBeVisible();
  await expectAccessible(page);
  await title.fill("Ein blauer Ball (de)");
  await expect(page.getByText("Shown to you as")).toBeHidden();
  await save(page);
  await expect(ideaRow(page, "Ein blauer Ball")).toBeVisible();

  await button(page, "Show the original").click();
  await expect(ideaRow(page, "Ein blauer Ball (de)")).toBeVisible();
  await expect(ideaRow(page, "One space puzzle")).toBeVisible();
});

test("private ideas are translated for the one who saved them", async ({ page }) => {
  await page.goto("/private/new");
  await signIn(page, someone());
  await page.getByLabel("Who is it for?").fill("Anna");
  await page.getByLabel("What is it?").fill("Ein Ring (de)");
  await save(page);
  await expect(heading(page, "Ein Ring")).toBeVisible();
  await expect(page.getByText("Translated automatically.")).toBeVisible();
  await heading(page, "Ein Ring").getByRole("link").click();
  await expect(page.getByLabel("What is it?")).toHaveValue("Ein Ring (de)");
  await expect(page.getByText("Shown to you as “Ein Ring”.")).toBeVisible();
});
