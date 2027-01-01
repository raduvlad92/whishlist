import { type Browser, expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { leo, simpleWish } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRows,
  openAddress,
  openIdea,
  returnToTab,
  signIn,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const puzzle = "One space puzzle";
const names = (page: Page) => page.getByRole("article").getByRole("heading");
const rows = (page: Page) => ideaRows(page).getByRole("link");

/** An idea whose only option has the same name, so that links can show it. */
const idea = (title: string, amount: number | null, currency: "EUR" | "RON" = "EUR") => ({
  ...simpleWish(title),
  options: [
    { label: title, price: amount ? { amountMinor: amount * 100, currency } : null, offers: [] },
  ],
});

/** The puzzle and eight more ideas, all of them on every link. */
async function seedMany() {
  const wishes = [
    ...leo.wishes,
    // Only the title, because the fixture cannot return an option with this name.
    { ...idea("Lamp", 40), title: "Büro lamp", tags: ["Room"] },
    { ...idea("Ball", 8), tags: ["Outdoor"] },
    idea("Kite", null),
    { ...idea("Tent", 90, "RON"), tags: ["outdoor"] },
    { ...idea("Book", 14), mostWanted: true },
    idea("Moon poster", 10),
    idea("Drum", 20),
    idea("Scooter", 60),
  ];
  const labels = wishes.flatMap(({ options }) => options.map(({ label }) => label));
  const show = <T extends object>(share: T) => ({ ...share, optionLabels: labels });
  const { family, leo: own } = leo.shares;
  return seedLeo({
    wishes,
    shares: { class: leo.shares.class, family: show(family), leo: show(own) },
  });
}

const openGuest = async (browser: Browser, link: Parameters<typeof addressOf>[0]) => {
  const page = await openAddress(browser, addressOf(link));
  await expect(names(page)).toHaveCount(9);
  return page;
};

/** On a phone with prices, the field is behind a button. */
async function find(page: Page, text: string) {
  const field = page.getByLabel("Find an idea");
  const opener = button(page, "Search");
  if (await opener.isVisible()) {
    await opener.click();
    await expect(field).toBeFocused();
  }
  await field.fill(text);
}

test("organisers find ideas by what they remember about them", async ({ page }) => {
  const { listId, owner } = await seedMany();
  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await expect(rows(page)).toHaveCount(9);
  const search = page.getByLabel("Find an idea");
  await search.fill("moon");
  await expect(rows(page)).toHaveText([puzzle, "Moon poster"]);
  await expect(page.getByText("Showing 2 of 9 ideas.")).toBeVisible();
  await search.fill("BURO");
  await expect(rows(page)).toHaveText(["Büro lamp"]);
  await search.fill("grandma");
  await expect(rows(page)).toHaveText([puzzle]);
  await search.fill("dinosaur");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("No idea matches.")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Show all").click();
  await expect(search).toBeFocused();
  await expect(rows(page)).toHaveCount(9);

  await button(page, "Sort and filter").click();
  await page.getByLabel("Tag").selectOption("Outdoor");
  await expect(rows(page)).toHaveText(["Ball", "Tent"]);
  await page.getByLabel("Sort by").selectOption("Newest first");
  await expect(rows(page)).toHaveText(["Tent", "Ball"]);
  await expectAccessible(page);

  // Editing one of them comes back to the same view. Adding one shows the whole list.
  await openIdea(page, "Ball");
  await page.getByLabel("Most wanted").check();
  await button(page, "Save").click();
  await expect(rows(page)).toHaveText(["Tent", "Ball"]);
  await page.getByLabel("New idea").fill("Skates");
  await button(page, "Add").click();
  await expect(rows(page)).toHaveCount(10);
  await expect(rows(page).last()).toHaveText("Skates");
});

test("guests narrow the list by price, and private words lead nowhere", async ({ browser }) => {
  const { links } = await seedMany();
  const guest = await openGuest(browser, links.family);
  await expect(guest.getByLabel("Tag")).toHaveCount(0);
  // Only two ideas cost less than €10, which would leave them little to choose from.
  await expect(guest.getByRole("button", { name: /^Up to/ })).toHaveText(["€15", "€20", "€40"]);
  await button(guest, "Up to €15").click();
  await expect(names(guest)).toHaveText([puzzle, "Ball", "Book", "Moon poster"]);
  await expect(button(guest, "Up to €15")).toHaveAttribute("aria-pressed", "true");
  await expect(guest.getByText("Ideas without a price are left out.")).toBeVisible();
  await button(guest, "Up to €20").click();
  await expect(names(guest)).toHaveText([puzzle, "Ball", "Book", "Moon poster", "Drum"]);
  // The most expensive puzzle does not fit, and the card says that it is there.
  await expect(guest.getByRole("article", { name: puzzle })).toContainText(
    "1 more option costs more than that.",
  );
  await expect(guest.getByText("Galaxy")).toHaveCount(0);
  await guest.getByLabel("Sort by").selectOption("Lowest price first");
  await expect(names(guest)).toHaveText(["Ball", "Moon poster", puzzle, "Book", "Drum"]);
  await expectAccessible(guest);

  // A name that is only hidden by the amount is not reported as missing.
  await find(guest, "scooter");
  await expect(guest.getByText("It’s there, but your filters hide it.")).toBeVisible();
  await expectAccessible(guest);
  await button(guest, "Show it").click();
  await expect(names(guest)).toHaveText(["Scooter"]);
  await button(guest, "Show all").click();
  await expect(names(guest)).toHaveCount(9);
  await button(guest, "Up to €40").click();
  await expect(names(guest)).toHaveCount(6);
  await button(guest, "Up to €40").click();
  await expect(names(guest)).toHaveCount(9);

  for (const link of [links.family, links.leo]) {
    const other = await openGuest(browser, link);
    for (const word of ["grandma", "outdoor", "Class parents"]) {
      await find(other, word);
      await expect(other.getByText("No idea matches.")).toBeVisible();
      await expect(names(other)).toHaveCount(0);
    }
  }
});

test("a gift that somebody takes stays where it is while others look at it", async ({ browser }) => {
  const { links } = await seedMany();
  const guest = await openGuest(browser, links.family);
  const other = await openGuest(browser, links.family);
  const choose = (page: Page, name: string) =>
    page.getByRole("button", { name: `I’ll get this: ${name}` });
  const all = await names(guest).allTextContents();
  // Even on a small phone, and with everything there is for searching above it.
  await expect(names(guest).first()).toBeInViewport();

  await choose(other, "Ball").click();
  await expect(other.getByRole("status")).toContainText("Ball is reserved for you.");
  await returnToTab(guest);
  await expect(guest.getByText("Someone has this covered.")).toBeVisible();
  await expect(names(guest)).toHaveText(all);

  // Taken by someone else a moment earlier. The card says so.
  await choose(other, "Kite").click();
  await expect(other.getByRole("status")).toContainText("Kite is reserved for you.");
  await choose(guest, "Kite").click();
  const kite = guest.getByRole("article", { name: "Kite" });
  await expect(kite.getByText("Someone just reserved this.")).toBeVisible();
  await expect(heading(guest, "Kite")).toBeFocused();
  await expect(names(guest)).toHaveText(all);

  // Whoever comes later finds it with what others have, below everything they can choose.
  const later = await openGuest(browser, links.family);
  const taken = ["Ball", "Kite"];
  await expect(names(later)).toHaveText([...all.filter((name) => !taken.includes(name)), ...taken]);

  // Leo's own view has no prices to choose from, so there is room for the field on every phone.
  const own = await openGuest(browser, links.leo);
  await expect(own.getByLabel("Sort by")).toBeVisible();
  await expect(own.getByLabel("Find an idea")).toBeVisible();
  await expect(own.getByRole("button", { name: /^Up to/ })).toHaveCount(0);
  await expectAccessible(own);
});

test("a short list has no search", async ({ browser }) => {
  const { links } = await seedLeo();
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(heading(guest, puzzle)).toBeVisible();
  await expect(guest.getByLabel("Find an idea")).toHaveCount(0);
});
