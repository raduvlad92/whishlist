import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  button,
  expectAccessible,
  expectLoaded,
  heading,
  ideaRow,
  ideaRows,
  openIdea,
  openLeosList,
  someone,
  signIn,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function paste(page: Page, text: string) {
  await page.getByLabel("New idea").fill(text);
  await button(page, "Add").click();
  await expect(heading(page, "Check what you pasted")).toBeFocused();
}

const row = (page: Page, name: string | RegExp) => page.getByRole("article", { name });
const press = (within: Locator, name: string) => within.getByRole("button", { name }).click();

test("a mixed paste keeps every row through a reload and adds each idea once", async ({ page }) => {
  await openLeosList(page);
  const many = Array.from(
    { length: 27 },
    (_, i) => `Toy ${i + 1} https://example.com/toy/${i + 1}`,
  );
  await paste(
    page,
    [
      "Moon lamp https://example.com/lamp?utm_source=chat",
      "Lamp https://example.com/lamp",
      "http://old.example.com/kite",
      "A football",
      ...many,
    ].join("\n"),
  );
  await expect(heading(page, "0 of 30 decided")).toBeVisible();
  await expect(page.getByText("1 more is waiting after these.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(30);
  await expect(row(page, "2. Lamp")).toContainText("This is the same link as number 1.");
  await expect(row(page, "3. http://old.example.com/kite")).toContainText(
    "We can’t use this link.",
  );
  await expect(row(page, "4. A football")).toContainText("There is no link here.");
  await expectAccessible(page);

  await button(page, "Add 27 ready ideas").click();
  await expect(heading(page, "27 of 30 decided")).toBeFocused();
  await expect(row(page, "2. Lamp")).toContainText("This link is already in “Moon lamp”.");
  await page.reload();
  await expect(heading(page, "27 of 30 decided")).toBeVisible();
  await expect(button(page, "Add 27 ready ideas")).toHaveCount(0);

  await press(row(page, "4. A football"), "Use it without a link");
  await expect(page.getByRole("heading", { name: "4. A football" })).toBeFocused();
  await press(row(page, "4. A football"), "Add A football");
  await expect(row(page, "4. A football")).toContainText("Added to the list.");

  await expect(page.getByText("Links that you leave undecided are deleted")).toBeVisible();
  await page.getByRole("link", { name: "Finish later" }).click();
  await expect(ideaRow(page, "Moon lamp")).toHaveCount(1);
  await expect(ideaRow(page, "A football")).toHaveCount(1);
  await expect(ideaRow(page, "Lamp")).toHaveCount(0);
  await page.getByRole("link", { name: "3 pasted links are waiting for you" }).click();

  await press(row(page, "2. Lamp"), "Skip Lamp");
  await expect(row(page, "2. Lamp")).toContainText("Skipped.");
  // Its name changes on the way.
  const kite = row(page, /^3\. /);
  await press(kite, "Edit http://old.example.com/kite");
  await kite.getByLabel("What is it?").fill("A kite");
  await press(kite, "Save");
  await expect(kite.getByText("Paste the whole link. It starts with https://.")).toBeVisible();
  await expect(kite.getByLabel("Shop link (optional)")).toBeFocused();
  await expectAccessible(page);
  await kite.getByLabel("Shop link (optional)").fill("https://example.com/kite");
  await kite.getByLabel("Price in EUR").fill("7,50");
  await press(kite, "Save");
  await expect(kite).toContainText("€7.50");
  await press(kite, "Add A kite");
  await expect(heading(page, "Everything here is decided")).toBeFocused();
  await expectAccessible(page);

  await button(page, "Continue with the rest").click();
  await expect(heading(page, "0 of 1 decided")).toBeVisible();
  await expect(row(page, "1. Toy 27")).toBeVisible();
  await button(page, "Add 1 ready idea").click();
  await page.getByRole("link", { name: "Back to the list" }).click();
  await expect(page.getByText(/waiting for you/)).toHaveCount(0);
  await expect(ideaRow(page, "Toy 27")).toHaveCount(1);
});

test("the shop's page gives what is missing, and what was typed first stays", async ({
  page,
}) => {
  await openLeosList(page);
  await paste(
    page,
    [
      "https://www.ikea.com/de/de/p/slow-toy-train-12345678/",
      "Socks for Leo https://www.tchibo.de/products/1/socks-sizes",
      "https://www.tchibo.de/products/2/kite-gone",
      "https://www.tchibo.de/products/3/moved-story-book",
      "https://example.com/wooden-blocks",
    ].join("\n"),
  );
  await expect(page.getByText("We look at the shop’s page for each link")).toBeVisible();
  const progress = page.getByRole("status");
  await expect(progress).toHaveText("Looking at the shops’ pages…");
  const train = row(page, /^1\. /);
  await expect(train).toContainText("Looking at the shop’s page…");
  await expect(train.getByRole("button", { name: /^Add / })).toHaveCount(0);
  await press(train, "Edit Slow toy train");
  await train.getByLabel("What is it?").fill("A train");
  // The shop answers while the form is open.
  await expect(train.getByLabel("Price in EUR")).toHaveValue("19.99", { timeout: 15_000 });
  await expect(train.getByLabel("What is it?")).toHaveValue("A train");
  await expect(progress).toHaveText("We’ve looked at the shops’ pages.");
  await expectAccessible(page);
  await press(train, "Save");
  const named = row(page, "1. A train");
  await expect(named).toContainText(/€19\.99 · Seen on \w+ \d+, \d{4}/);
  await expect(named).toContainText("It comes in a box with a ribbon.");
  await expectLoaded(named.getByRole("img", { name: "Picture of A train" }));

  const socks = row(page, "2. Socks for Leo");
  await expect(socks).toContainText("€19.99");
  await expect(socks).toContainText("This is the lowest price.");
  const kite = row(page, "3. Kite gone");
  await expect(kite).toContainText("We couldn’t read the shop’s page.");
  await press(kite, "Try again: Kite gone");
  await expect(page.getByRole("heading", { name: "3. Kite gone" })).toBeFocused();
  await expect(kite).toContainText("We couldn’t read the shop’s page.");
  await expect(row(page, "4. Story book, from the shop")).toContainText("€19.99 · Seen on");
  await expect(row(page, "5. Wooden blocks")).toContainText("We couldn’t read the shop’s page.");
  await expectAccessible(page);

  await button(page, "Add 5 ready ideas").click();
  await expect(heading(page, "Everything here is decided")).toBeFocused();
  await page.getByRole("link", { name: "Back to the list" }).click();
  await expect(ideaRow(page, "A train")).toContainText("€19.99");
  await expect(ideaRow(page, "Story book, from the shop")).toContainText("€19.99");
  await expectLoaded(ideaRow(page, "A train").locator("img"));

  // The date goes with the price, and leaves with it.
  await openIdea(page, "A train");
  await expect(page.getByLabel("Note for guests")).toHaveValue("It comes in a box with a ribbon.");
  const seen = page.getByText(/^€19\.99 · Seen on \w+ \d+, \d{4}$/);
  await expect(seen).toBeVisible();
  await page.getByLabel("Price in EUR").fill("18");
  await expect(seen).toHaveCount(0);
  await page.getByLabel("Price in EUR").fill("19,99");
  await expect(seen).toBeVisible();
  await expectAccessible(page);
});

test("a pasted link can become another shop or another option", async ({ page }) => {
  await openLeosList(page);
  await paste(
    page,
    "Mars https://shop.example.com/mars\nhttps://example.com/p/space-puzzle-saturn\nhttps://example.com/p/3",
  );
  // All tests together have two of its pages looked at at the same time.
  await expect(page.getByRole("status")).toHaveText("We’ve looked at the shops’ pages.", {
    timeout: 15_000,
  });
  const mars = row(page, "1. Mars");
  await expect(mars).toContainText("This looks like “One space puzzle”");
  await press(mars, "Add to an existing idea");
  await expect(mars.getByLabel("Which idea?")).toBeFocused();
  await expect(mars.getByRole("radio", { name: /^Same thing/ })).toBeChecked();
  await expect(mars.getByLabel("Which option is the same?")).toHaveValue(/.+/);
  await expect(mars.getByRole("option", { name: "Mars" })).toHaveJSProperty("selected", true);
  await expectAccessible(page);
  await mars.getByRole("button", { name: "Add", exact: true }).click();
  await expect(mars).toContainText("Added to the list.");

  const saturn = row(page, "2. Space puzzle saturn");
  await press(saturn, "Add to an existing idea");
  await saturn.getByRole("button", { name: "Add", exact: true }).click();
  await expect(saturn.getByText("Choose an idea.")).toBeVisible();
  await saturn.getByLabel("Which idea?").selectOption("One space puzzle");
  await saturn.getByRole("radio", { name: /^Another option/ }).check();
  await saturn.getByRole("button", { name: "Add", exact: true }).click();
  await expect(saturn).toContainText("Added to the list.");

  // Without a name, it can only be another shop for something that has one.
  const unnamed = row(page, "3. example.com");
  await expect(unnamed).toContainText("It needs a name first.");
  await press(unnamed, "Skip example.com");
  await expect(heading(page, "Everything here is decided")).toBeFocused();
  await press(unnamed, "Take back example.com");
  await expect(heading(page, "2 of 3 decided")).toBeVisible();

  await page.getByRole("link", { name: "Finish later" }).click();
  await openIdea(page, "One space puzzle");
  const option = (number: number) => page.getByRole("group", { name: `Option ${number}` });
  await expect(option(2).getByLabel("Shop link 1")).toHaveValue("https://shop.example.com/mars");
  await expect(option(4).getByLabel("Option 4", { exact: true })).toHaveValue(
    "Space puzzle saturn",
  );
});

test("ideas can be typed one after the other, or several at once", async ({ page }) => {
  await openLeosList(page);
  const field = page.getByLabel("New idea");
  const news = page.getByRole("region", { name: "Ideas" }).getByRole("status");
  await field.fill("A telescope");
  await field.press("Enter");
  await expect(news.filter({ hasText: "“A telescope” is on the list." })).toBeVisible();
  await expect(
    news.filter({ hasText: "1 new idea is not in any link yet: A telescope" }),
  ).toBeVisible();
  await expect(ideaRow(page, "A telescope")).toContainText("Only you see this");
  // Ready for the next one.
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await expectAccessible(page);

  await field.fill("A kite");
  await field.press("Shift+Enter");
  await field.pressSequentially("A ball");
  await expect(field).toHaveValue("A kite\nA ball");
  await field.press("Enter");
  await expect(news.filter({ hasText: "2 ideas are on the list." })).toBeVisible();
  // Nobody has decided about the first one yet, so it is still part of this.
  await expect(
    news.filter({ hasText: "3 new ideas are not in any link yet: A telescope, A kite, A ball" }),
  ).toBeVisible();
  await expect(ideaRows(page).getByRole("link")).toHaveText([
    "One space puzzle",
    "A telescope",
    "A kite",
    "A ball",
  ]);
  await expectAccessible(page);

  await field.fill("x".repeat(121));
  await field.press("Enter");
  await expect(page.getByRole("alert")).toContainText("at most 120 characters");
  await expect(field).toHaveValue("x".repeat(121));
  await expect(ideaRows(page)).toHaveCount(4);
});

test("a new list can start with names and links together", async ({ page }) => {
  await page.goto("/lists/new");
  await signIn(page, someone());
  await page.getByLabel("Who is it for?").fill("Mia");
  await page.getByLabel("Name of the list").fill("Mia turns one");
  await page
    .getByLabel("First ideas (optional)")
    .fill("A swing\nTeddy https://example.com/teddy\nhttps://example.com/p/3");
  await button(page, "Save list").click();
  // Names become ideas at once. Links say little about what they lead to, so they come first.
  await expect(heading(page, "0 of 2 decided")).toBeVisible();
  await button(page, "Add 1 ready idea").click();
  await page.getByRole("link", { name: "Finish later" }).click();
  await expect(heading(page, "Mia turns one")).toBeVisible();
  await expect(ideaRows(page).getByRole("link")).toHaveText(["A swing", "Teddy"]);
  await expect(page.getByRole("link", { name: "1 pasted link is waiting for you" })).toBeVisible();
});
