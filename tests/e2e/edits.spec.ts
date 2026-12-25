import { expect, type Page, test } from "@playwright/test";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  isWide,
  openAddress,
  openIdea,
  openLeosList,
  returnToTab,
  saveForLinks,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const question = (page: Page) => heading(page, "Which links show the change?");
const title = (page: Page) => page.getByLabel("What is it?");
const box = (page: Page, name: string | RegExp) => page.getByRole("checkbox", { name });
/** What a link could show as well. */
const inLink = (page: Page, name: string) => page.getByRole("group", { name });

test("a different gift reaches the links that the organiser leaves ticked", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "One space puzzle")).toBeVisible();

  await openIdea(page, "One space puzzle");
  await title(page).fill("Any space puzzle");
  await button(page, "Save").click();
  await expect(question(page)).toBeFocused();
  await expect(page.getByText("Any space puzzle")).toBeVisible();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(3);
  // Nothing on this page tells that somebody chose it.
  await expect(page.locator("main")).not.toContainText(/reserved|chose|taken/i);
  await expectAccessible(page);

  // Going back keeps what was typed, and asks again.
  await button(page, "Back").click();
  await expect(heading(page, "Edit idea")).toBeFocused();
  await expect(title(page)).toHaveValue("Any space puzzle");
  await button(page, "Save").click();
  await box(page, /^Family/).uncheck();
  await button(page, "Save").click();
  await expect(ideaRow(page, "Any space puzzle")).toContainText("Saved");

  await returnToTab(guest);
  // Their own gift stays what they agreed to.
  await expect(
    guest.getByText("The organiser has changed this since you chose it. It now says:"),
  ).toBeVisible();
  await expect(guest.getByText("Any space puzzle, Mars")).toBeVisible();
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  await returnToTab(grandma);
  await expect(grandma.getByText("No ideas available right now.")).toBeVisible();
});

test("something new is shown where the organiser ticks it", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  const option = (number: number) => page.getByRole("group", { name: `Option ${number}` });
  await option(2).getByRole("button", { name: "Add a shop link" }).click();
  await option(2).getByLabel("Shop link 1", { exact: true }).fill("https://shop.example.com/mars");
  await button(page, "Add another option").click();
  await option(4).getByLabel("Option 4", { exact: true }).fill("Saturn");
  await option(4).getByLabel("Price in EUR", { exact: true }).fill("18");
  await button(page, "Save").click();

  await expect(question(page)).toBeFocused();
  // The old options stay as they are, so there is nothing to untick.
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(inLink(page, "Class parents").getByRole("checkbox")).toHaveCount(2);
  await expect(inLink(page, "Class parents")).toContainText("New shop · €15");
  await expect(inLink(page, "Class parents")).toContainText("New option · €18");
  await expectAccessible(page);
  await inLink(page, "Class parents").getByRole("checkbox", { name: "Mars" }).check();
  await inLink(page, "Family").getByRole("checkbox", { name: "Saturn" }).check();
  await button(page, "Save").click();
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");

  const guest = await openAddress(browser, addressOf(links.class));
  await expect(guest.getByRole("link", { name: /shop\.example\.com/ })).toBeVisible();
  expect(await guest.content()).not.toContain("Saturn");
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(grandma.getByRole("button", { name: "I’ll get this: Saturn" })).toBeVisible();
  expect(await grandma.content()).not.toContain("shop.example.com");
});

test("pressing twice by accident does not skip the second step", async ({ page }) => {
  await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await title(page).fill("Any space puzzle");
  // On a low screen, the buttons of both steps are at the bottom edge.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 });
  const twice = async (name: string) => {
    const { x, y, width, height } = (await button(page, name).boundingBox())!;
    await page.mouse.dblclick(x + width / 2, y + height / 2, { delay: 40 });
  };
  await twice("Save");
  await expect(question(page)).toBeVisible();
  await button(page, "Back").click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(ideaRow(page, "One space puzzle")).toBeVisible();

  // The preview of a link is the second step on a phone.
  if (isWide(page)) return;
  await page.getByRole("link", { name: "Create a link" }).click();
  await box(page, "Moon").check();
  await twice("Preview");
  await expect(heading(page, "This is what they will see")).toBeVisible();
  await button(page, "Create a link").click();
  await expect(heading(page, "Family and friends")).toBeVisible();
});

test("a note or a price is saved without a question", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await page.getByLabel("Note for guests (optional)").fill("Ages 7 and up");
  await button(page, "Save").click();
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(guest.getByText("Ages 7 and up")).toBeVisible();
});

test("the question notices a change from another tab", async ({ page, context }) => {
  await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await title(page).fill("A big puzzle");
  await button(page, "Save").click();
  await expect(question(page)).toBeVisible();

  const other = await context.newPage();
  await other.goto(new URL(page.url()).pathname);
  await title(other).fill("A small puzzle");
  await saveForLinks(other);
  await expect(ideaRow(other, "A small puzzle")).toBeVisible();

  await button(page, "Save").click();
  await expect(page.getByRole("alert")).toContainText("This was changed somewhere else");
  await expectAccessible(page);
  await button(page, "Load the latest version").click();
  await expect(heading(page, "Edit idea")).toBeFocused();
  await expect(title(page)).toHaveValue("A small puzzle");
});

test("after a reload, the second step of a form waits until it is asked for", async ({ page }) => {
  await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await title(page).fill("A big puzzle");
  await button(page, "Save").click();
  await expect(question(page)).toBeVisible();
  // Nothing of it was saved.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await expect(title(page)).toHaveValue("One space puzzle");
  await expect(page).not.toHaveURL(/links/);
  await title(page).fill("A big puzzle");
  await expect(title(page)).toBeFocused();

  // The preview of a link is the second step on a phone.
  if (isWide(page)) return;
  await page.getByRole("link", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "Create a link" }).click();
  await box(page, "Moon").check();
  await button(page, "Preview").click();
  await expect(heading(page, "This is what they will see")).toBeVisible();
  await page.reload();
  await box(page, "Moon").check();
  await expect(heading(page, "Create a link")).toBeVisible();
});
