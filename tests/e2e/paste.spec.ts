import { expect, type Locator, type Page, test } from "@playwright/test";
import { button, expectAccessible, heading, openLeosList, shop } from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function paste(page: Page, text: string) {
  await page.getByRole("link", { name: "Paste links" }).click();
  await page.getByLabel("Links or text").fill(text);
  await button(page, "Check them").click();
  await expect(heading(page, "Check what you pasted")).toBeFocused();
}

const row = (page: Page, name: string | RegExp) => page.getByRole("article", { name });
const press = (within: Locator, name: string) => within.getByRole("button", { name }).click();

test("a mixed paste keeps every row through a reload and adds each idea once", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Paste links" }).click();
  await expect(heading(page, "Paste shop links")).toBeFocused();
  await button(page, "Check them").click();
  await expect(page.getByText("Paste at least one link.")).toBeVisible();
  await expectAccessible(page);

  const many = Array.from({ length: 27 }, (_, i) => `Toy ${i + 1} https://example.com/toy/${i + 1}`);
  await page.getByLabel("Links or text").fill(
    [
      "Moon lamp https://example.com/lamp?utm_source=chat",
      "Lamp https://example.com/lamp",
      "http://old.example.com/kite",
      "A football",
      ...many,
    ].join("\n"),
  );
  await expect(
    page.getByText("30 links found. The last one comes after the others."),
  ).toBeVisible();
  await button(page, "Check them").click();
  await expect(heading(page, "0 of 30 decided")).toBeVisible();
  await expect(page.getByText("1 more is waiting after these.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(30);
  await expect(row(page, "2. Lamp")).toContainText("This is the same link as number 1.");
  await expect(row(page, "3. http://old.example.com/kite")).toContainText("We can’t use this link.");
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

  await page.getByRole("link", { name: "Finish later" }).click();
  await expect(heading(page, "Moon lamp")).toHaveCount(1);
  await expect(heading(page, "A football")).toHaveCount(1);
  await expect(heading(page, "Lamp")).toHaveCount(0);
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
  await expect(heading(page, "Toy 27")).toHaveCount(1);
});

test("a pasted link can become another shop or another option", async ({ page }) => {
  await openLeosList(page);
  await paste(
    page,
    "Mars https://shop.example.com/mars\nhttps://example.com/p/space-puzzle-saturn\nhttps://example.com/p/3",
  );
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
  const puzzle = page.getByRole("article", { name: "One space puzzle" });
  await expect(shop(puzzle, "shop.example.com")).toBeVisible();
  await expect(puzzle.getByText("Space puzzle saturn")).toBeVisible();
});
