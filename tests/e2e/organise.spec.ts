import { expect, type Page, test } from "@playwright/test";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  holdEnter,
  ideaRow,
  ideaRows,
  openAddress,
  openIdea,
  openLeosList,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const puzzle = "One space puzzle";
const titles = (page: Page) => page.getByRole("main").getByRole("listitem");

async function openOrder(page: Page) {
  await page.getByRole("link", { name: "Change the order" }).click();
  await expect(heading(page, "Change the order")).toBeFocused();
}

test("ideas can be put in order with the keyboard alone", async ({ page }) => {
  await openLeosList(page, ["Ball", "Kite", "Lamp"]);
  await openOrder(page);
  await expect(titles(page)).toHaveText([puzzle, "Ball", "Kite", "Lamp"]);
  const down = button(page, "Move Ball down");
  await down.focus();
  await page.keyboard.press("Enter");
  await expect(titles(page)).toHaveText([puzzle, "Kite", "Ball", "Lamp"]);
  await expect(page.getByRole("status")).toHaveText("Ball is now 3 of 4.");
  await expect(down).toBeFocused();
  await expectAccessible(page);

  // Holding the key goes all the way and stops there, without losing the place.
  const up = button(page, "Move Lamp up");
  await holdEnter(up);
  await expect(titles(page)).toHaveText(["Lamp", puzzle, "Kite", "Ball"]);
  await expect(up).toBeFocused();
  await expect(up).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Lamp is now 1 of 4.");

  await page.reload();
  await expect(titles(page)).toHaveText(["Lamp", puzzle, "Kite", "Ball"]);
  await page.getByRole("link", { name: "Done" }).click();
  await expect(ideaRows(page)).toHaveText([/^Lamp/, /^One space/, /^Kite/, /^Ball/]);
});

test("an idea can be dragged further than the screen shows", async ({ page }) => {
  // As on a slow phone. The page has to scroll by time, not by how many frames were drawn.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) =>
      window.setTimeout(() => draw(performance.now()), 100);
  });
  const more = Array.from({ length: 24 }, (_, i) => `Idea ${i + 1}`);
  await openLeosList(page, more);
  await openOrder(page);
  const last = titles(page).last();
  await last.scrollIntoViewIfNeeded();
  const box = (await last.boundingBox())!;
  const x = box.x + 20;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, 10, { steps: 5 });
  // The rows stay where they are in the document until the drop.
  await expect(last).toHaveText("Idea 24");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(last).toHaveCSS("order", "0");
  await page.mouse.up();
  await expect(titles(page).first()).toHaveText("Idea 24");
  await expect(page.getByRole("status")).toHaveText("Idea 24 is now 1 of 25.");
  await page.reload();
  await expect(titles(page)).toHaveText(["Idea 24", puzzle, ...more.slice(0, -1)]);
});

test("tags stay with the organiser, and what is most wanted is for everyone", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page, ["Ball"]);
  await openIdea(page, "Ball");
  // Most ideas do without tags, so they are out of the way.
  await page.getByText("Tags and currency").click();
  const tags = page.getByLabel("Tags (optional)");
  await tags.fill("Outdoor, " + "x".repeat(31));
  await button(page, "Save").click();
  await expect(tags).toBeFocused();
  await expect(page.getByText("A tag can have up to 30 characters.")).toBeVisible();
  await expectAccessible(page);
  await tags.fill("Outdoor,outdoor");
  await button(page, "Add the tag Maybe from Grandma").click();
  await expect(tags).toBeFocused();
  await expect(tags).toHaveValue("Outdoor, Maybe from Grandma");
  await button(page, "Save").click();
  const ball = ideaRow(page, "Ball");
  await expect(ball).toContainText("#Outdoor #Maybe from Grandma");
  await expect(ball).not.toContainText("Most wanted");
  await openIdea(page, "Ball");
  await page.getByLabel("Most wanted").check();
  await button(page, "Save").click();
  await expect(ball).toContainText("Most wanted");
  await expectAccessible(page);

  for (const link of [links.class, links.leo]) {
    const other = await openAddress(browser, addressOf(link));
    await expect(other.getByRole("article", { name: puzzle })).toContainText("Most wanted");
    await expect(other.locator("body")).not.toContainText("Grandma");
    await expectAccessible(other);
  }
});
