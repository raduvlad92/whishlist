import { expect, test } from "@playwright/test";
import {
  addressOf,
  backToLeosList,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  quickAdd,
  returnToTab,
  save,
  showIdeas,
  shownTo,
  startSharing,
  unfold,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("a new idea reaches a link with one press, and leaves it the same way", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(heading(guest, "One space puzzle")).toBeVisible();

  await quickAdd(page).fill("A telescope");
  await button(page, "Add").click();
  // These links don't follow the list, so nobody sees it until the organiser says so.
  const news = page.getByText("Only you can see this so far: A telescope");
  await expect(news).toBeVisible();
  await returnToTab(guest);
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  await expect(heading(guest, "A telescope")).toHaveCount(0);

  await button(page, "Show to Class parents").press("Enter");
  await expect(page.getByText("Class parents can see it")).toBeVisible();
  await expect(button(page, "Hide from Class parents")).toBeFocused();
  await expect(button(page, "Show to Family")).toBeVisible();
  await expect(news).toHaveCount(0);
  await expect(ideaRow(page, "A telescope")).not.toContainText("Only you see this");
  await expectAccessible(page);
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "One space puzzle")).toBeVisible();
  await expect(heading(grandma, "A telescope")).toHaveCount(0);

  await button(page, "Hide from Class parents").click();
  await expect(button(page, "Show to Class parents")).toBeVisible();
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toHaveCount(0);
});

test("new ideas wait together until somebody decides about them", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await quickAdd(page).fill("A telescope\nA kite");
  await button(page, "Add").click();
  await expect(page.getByText("Only you can see this so far: A telescope, A kite")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Show these 2 to Family").click();
  await expect(page.getByText("Family can see it")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "A telescope")).toBeVisible();
  await expect(heading(grandma, "A kite")).toBeVisible();

  // What was typed goes along to the page with everything else. The rest of it waits.
  await quickAdd(page).fill("A drum\nA ball");
  await page.getByRole("link", { name: "Add with details" }).click();
  await expect(page.getByLabel("What is it?")).toHaveValue("A drum");
  await shownTo(page, "Family").check();
  await save(page);
  await expect(ideaRow(page, "A drum")).toContainText("Saved");
  await expect(quickAdd(page)).toHaveValue("A ball");
  // That page asked already who can see it.
  await expect(page.getByText(/^Only you can see this so far/)).toHaveCount(0);
  await returnToTab(grandma);
  await expect(heading(grandma, "A drum")).toBeVisible();

  // Changing a link is a decision about everything on the list.
  await button(page, "Add").click();
  await expect(page.getByText("Only you can see this so far: A ball")).toBeVisible();
  await page.getByRole("link", { name: "Family", exact: true }).click();
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await save(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await backToLeosList(page);
  await expect(ideaRow(page, "A ball")).toContainText("Only you see this");
  await expect(page.getByText(/^Only you can see this so far/)).toHaveCount(0);
});

test("the form of an idea decides who can see it", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  await expect(shownTo(page, "Class parents")).toBeChecked();
  await expect(page.getByText("Only part of it is shown")).toBeVisible();
  await shownTo(page, "Family").uncheck();
  // Off and on again means all of it.
  await shownTo(page, "Class parents").uncheck();
  await shownTo(page, "Class parents").check();
  await expect(page.getByText("Only part of it is shown")).toHaveCount(0);
  await expectAccessible(page);

  const guest = await openAddress(browser, addressOf(links.class));
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  await expect(guest.getByText("Galaxy")).toHaveCount(0);
  await save(page);
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");
  await returnToTab(guest);
  await expect(guest.getByText("Galaxy")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(grandma.getByText("No ideas available right now.")).toBeVisible();
  await expectAccessible(grandma);
  await openIdea(page, "One space puzzle");
  await expect(shownTo(page, "Family")).not.toBeChecked();
});

test("what was typed is still there after a look at another page", async ({ page }) => {
  await openLeosList(page, ["Ball"]);
  await openIdea(page, "Ball");
  await page.getByLabel("What is it?").fill("A red ball");
  await backToLeosList(page);
  await expect(ideaRow(page, "Ball")).toBeVisible();
  await openIdea(page, "Ball");
  await expect(page.getByText("These are your unsaved changes.")).toBeVisible();
  await expect(page.getByLabel("What is it?")).toHaveValue("A red ball");
  await expectAccessible(page);
  await button(page, "Discard").click();
  await expect(page.getByLabel("What is it?")).toHaveValue("Ball");
  await expect(page.getByText("These are your unsaved changes.")).toHaveCount(0);

  // Cancel means that they no longer want it.
  await page.getByLabel("What is it?").fill("A blue ball");
  await page.getByRole("link", { name: "Cancel" }).click();
  await openIdea(page, "Ball");
  await expect(page.getByLabel("What is it?")).toHaveValue("Ball");

  // The choices for a link are kept as well.
  await backToLeosList(page);
  await startSharing(page);
  await showIdeas(page);
  await page.getByRole("checkbox", { name: "Ball" }).uncheck();
  await unfold(page, "Add a greeting");
  await page.getByLabel("Greeting", { exact: true }).fill("Thank you!");
  await backToLeosList(page);
  await startSharing(page);
  await showIdeas(page);
  await expect(page.getByRole("checkbox", { name: "Ball" })).not.toBeChecked();
  await unfold(page, /^Greeting/);
  await expect(page.getByLabel("Greeting", { exact: true })).toHaveValue("Thank you!");
});

test("an address that leads nowhere says so", async ({ page }) => {
  await openLeosList(page);
  for (const path of ["/nowhere", "/lists/nothing", "/private/nothing"]) {
    await page.goto(path);
    await expect(heading(page, "Nothing here")).toBeVisible();
    await expectAccessible(page);
  }
});
