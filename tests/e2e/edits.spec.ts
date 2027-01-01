import { expect, type Page, test } from "@playwright/test";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  pickKind,
  returnToTab,
  save,
  shownTo,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const title = (page: Page) => page.getByLabel("What is it?");
/** What the form says about people who may have chosen the idea. */
const notice = (page: Page) => page.getByText(/If somebody already chose/);

test("a different gift is announced, and nothing tells whether somebody chose it", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "One space puzzle")).toBeVisible();
  await openIdea(page, "One space puzzle");
  await expect(notice(page)).toHaveCount(0);
  await title(page).fill("Any space puzzle");
  await expect(notice(page)).toHaveText(
    "If somebody already chose this, they’ll see what changed.",
  );
  await expectAccessible(page);
  const before = await page.locator("main").innerText();

  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  expect(await page.locator("main").innerText()).toBe(before);

  await shownTo(page, "Family").uncheck();
  await save(page);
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

test("whatever is new about an idea appears where the idea does", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  const option = (number: number) => page.getByRole("group", { name: `Option ${number}` });
  await option(2).getByLabel("Link from a shop").fill("https://shop.example.com/mars");
  await button(page, "Add another option").click();
  await option(4).getByLabel("Option 4", { exact: true }).fill("Saturn");
  await option(4).getByLabel("Price in EUR", { exact: true }).fill("18");
  // That is no other gift for somebody who chose one of the others.
  await expect(notice(page)).toHaveCount(0);
  await expectAccessible(page);
  await save(page);
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");

  const guest = await openAddress(browser, addressOf(links.class));
  await expect(guest.getByRole("link", { name: /shop\.example\.com/ })).toBeVisible();
  await expect(guest.getByRole("button", { name: "I’ll get this: Saturn" })).toBeVisible();
  // What was left out of this link before is still left out.
  expect(await guest.content()).not.toContain("Galaxy");
});

test("a note or a price is saved without a word about it", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await page.getByLabel("Anything else to know?").fill("Ages 7 and up");
  await expect(notice(page)).toHaveCount(0);
  await save(page);
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(guest.getByText("Ages 7 and up")).toBeVisible();
});

test("a gift can become something to chip in for, and its guest finds out", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();

  await openIdea(page, "One space puzzle");
  await pickKind(page, "Chip in together");
  await page.getByLabel("Target in EUR").fill("90");
  await expect(notice(page)).toHaveText(
    "This will be a new idea. If somebody already chose the old one, they’ll see that it’s gone.",
  );
  await expectAccessible(page);
  await save(page);
  await expect(ideaRow(page, "One space puzzle")).toContainText("Target €90");
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");

  await returnToTab(guest);
  await expect(
    guest.getByText("This idea was withdrawn. Check with the organiser before buying."),
  ).toBeVisible();
  await expect(guest.getByRole("button", { name: /^I’ll chip in/ })).toBeVisible();
  await expectAccessible(guest);
});
