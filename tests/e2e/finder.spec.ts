import { type Browser, expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { leo, simpleWish } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  openAddress,
  returnToTab,
  signIn,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const puzzle = "One space puzzle";
const names = (page: Page) => page.getByRole("article").getByRole("heading");

/** An idea whose only option has the same name, so that links can show it. */
const idea = (title: string, amount: number | null, currency: "EUR" | "RON" = "EUR") => ({
  ...simpleWish(title),
  options: [
    { label: title, price: amount ? { amountMinor: amount * 100, currency } : null, offers: [] },
  ],
});

/** The puzzle and six more ideas, all of them on every link. */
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
  await expect(names(page)).toHaveCount(7);
  return page;
};

test("organisers find ideas by what they remember about them", async ({ page }) => {
  const { listId, owner } = await seedMany();
  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await expect(names(page)).toHaveCount(7);
  const search = page.getByLabel("Find an idea");
  await search.fill("moon");
  await expect(names(page)).toHaveText([puzzle, "Moon poster"]);
  await expect(page.getByText("Showing 2 of 7 ideas.")).toBeVisible();
  await search.fill("BURO");
  await expect(names(page)).toHaveText(["Büro lamp"]);
  await search.fill("grandma");
  await expect(names(page)).toHaveText([puzzle]);
  await search.fill("dinosaur");
  await expect(names(page)).toHaveCount(0);
  await expect(page.getByText("No idea matches.")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Show all").click();
  await expect(search).toBeFocused();
  await expect(names(page)).toHaveCount(7);

  await page.getByText("Sort and filter").click();
  await page.getByLabel("Tag").selectOption("Outdoor");
  await expect(names(page)).toHaveText(["Ball", "Tent"]);
  await page.getByLabel("Sort by").selectOption("Newest first");
  await expect(names(page)).toHaveText(["Tent", "Ball"]);
  await expectAccessible(page);

  // Editing one of them comes back to the same view. Adding one shows the whole list.
  await page.getByRole("link", { name: "Edit Ball" }).click();
  await page.getByLabel("Most wanted").check();
  await button(page, "Save").click();
  await expect(names(page)).toHaveText(["Tent", "Ball"]);
  await page.getByRole("link", { name: "Add an idea" }).click();
  await page.getByLabel("What is it?").fill("Skates");
  await button(page, "Save").click();
  await expect(names(page)).toHaveCount(8);
  await expect(names(page).last()).toHaveText("Skates");
});

test("guests narrow the list by price, and private words lead nowhere", async ({ browser }) => {
  const { links } = await seedMany();
  const guest = await openGuest(browser, links.family);
  await guest.getByText("Sort and filter").click();
  await expect(guest.getByLabel("Tag")).toHaveCount(0);
  const highest = guest.getByLabel("Highest price in EUR");
  await highest.fill("11");
  await expect(names(guest)).toHaveText([puzzle, "Ball", "Moon poster"]);
  await guest.getByLabel("Sort by").selectOption("Lowest price first");
  await expect(names(guest)).toHaveText(["Ball", "Moon poster", puzzle]);
  await highest.fill("a lot");
  await expect(guest.getByText("Write it like 12.50.")).toBeVisible();
  await expect(names(guest)).toHaveCount(7);
  await expectAccessible(guest);
  await highest.fill("");
  await expect(names(guest)).toHaveText([
    "Ball",
    "Moon poster",
    puzzle,
    "Book",
    "Büro lamp",
    "Kite",
    "Tent",
  ]);
  await guest.getByLabel("Currency").selectOption("RON");
  await guest.getByLabel("Highest price in RON").fill("100");
  await expect(names(guest)).toHaveText(["Tent"]);
  await button(guest, "Show all").click();

  for (const link of [links.family, links.leo]) {
    const other = await openGuest(browser, link);
    for (const word of ["grandma", "outdoor", "Class parents"]) {
      await other.getByLabel("Find an idea").fill(word);
      await expect(other.getByText("No idea matches.")).toBeVisible();
      await expect(names(other)).toHaveCount(0);
    }
  }
});

test("covered gifts can be hidden, but none disappears while someone looks at it", async ({
  browser,
}) => {
  const { links } = await seedMany();
  const guest = await openGuest(browser, links.family);
  const other = await openGuest(browser, links.family);
  const choose = (page: Page, name: string) =>
    page.getByRole("button", { name: `I’ll get this: ${name}` });
  await choose(other, "Ball").click();
  await expect(other.getByRole("status")).toContainText("Ball is reserved for you.");

  await returnToTab(guest);
  await expect(guest.getByText("Someone has this covered.")).toBeVisible();
  await guest.getByText("Sort and filter").click();
  await guest.getByLabel("Only what is still free").check();
  await expect(names(guest)).toHaveCount(6);
  await expect(guest.getByText("Showing 6 of 7 ideas.")).toBeVisible();
  await expectAccessible(guest);

  // Taken by someone else a moment earlier. The card stays and says so.
  await choose(other, "Kite").click();
  await expect(other.getByRole("status")).toContainText("Kite is reserved for you.");
  await choose(guest, "Kite").click();
  const kite = guest.getByRole("article", { name: "Kite" });
  await expect(kite.getByText("Someone has this covered.")).toBeVisible();
  await expect(heading(guest, "Kite")).toBeFocused();

  // What this guest chose is never hidden from them.
  await choose(guest, "Tent").click();
  await expect(guest.getByRole("status")).toContainText("Tent is reserved for you.");
  await guest.getByLabel("Only what is still free").uncheck();
  await guest.getByLabel("Only what is still free").check();
  await expect(names(guest)).toHaveText([puzzle, "Büro lamp", "Tent", "Book", "Moon poster"]);

  // Leo's own view offers nothing of the kind.
  const own = await openGuest(browser, links.leo);
  await own.getByText("Sort and filter").click();
  await expect(own.getByLabel("Sort by")).toBeVisible();
  await expect(own.getByLabel("Only what is still free")).toHaveCount(0);
  await expectAccessible(own);
});

test("a short list has no search", async ({ browser }) => {
  const { links } = await seedLeo();
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(heading(guest, puzzle)).toBeVisible();
  await expect(guest.getByLabel("Find an idea")).toHaveCount(0);
});
