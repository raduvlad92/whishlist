import { expect, type Page, test } from "@playwright/test";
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
  returnToTab,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const pressed = (page: Page, name: string, isPressed: boolean) =>
  expect(button(page, name)).toHaveAttribute("aria-pressed", String(isPressed));

test("a new idea reaches a link with one press, and leaves it the same way", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(heading(guest, "One space puzzle")).toBeVisible();

  await page.getByLabel("New idea").fill("A telescope");
  await button(page, "Add").click();
  // Nobody sees it until the organiser says so.
  await pressed(page, "Show in Class parents", false);
  await expect(page.getByText("Not in any link yet.")).toBeVisible();
  await returnToTab(guest);
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  await expect(heading(guest, "A telescope")).toHaveCount(0);

  await button(page, "Show in Class parents").click();
  await pressed(page, "Show in Class parents", true);
  await pressed(page, "Show in Family", false);
  await expect(page.getByText("Not in any link yet.")).toHaveCount(0);
  await expect(ideaRow(page, "A telescope")).not.toContainText("Only you see this");
  await expectAccessible(page);
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "One space puzzle")).toBeVisible();
  await expect(heading(grandma, "A telescope")).toHaveCount(0);

  await button(page, "Show in Class parents").click();
  await pressed(page, "Show in Class parents", false);
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toHaveCount(0);
});

test("the page of an idea says which links show it, and changes that at once", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  await openIdea(page, "One space puzzle");
  const shownIn = page.getByRole("region", { name: "Where it is shown" });
  const inLink = (name: string) => shownIn.getByRole("listitem").filter({ hasText: name });
  await expect(inLink("Class parents")).toContainText("Only part of it is shown");
  await expect(inLink("Family")).toContainText("Shown");
  await expectAccessible(page);

  await button(page, "Hide Family").click();
  await expect(inLink("Family")).toContainText("Not shown");
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(grandma.getByText("No ideas available right now.")).toBeVisible();
  await expectAccessible(grandma);

  await button(page, "Show all of it Class parents").click();
  await expect(button(page, "Hide Class parents")).toBeVisible();
  const guest = await openAddress(browser, addressOf(links.class));
  await expect(guest.getByText("Galaxy")).toBeVisible();

  // It has nothing to do with the form next to it, which is still unsaved.
  await page.getByLabel("What is it?").fill("A puzzle");
  await button(page, "Show Family").click();
  await expect(button(page, "Hide Family")).toBeVisible();
  await expect(page.getByLabel("What is it?")).toHaveValue("A puzzle");
  await button(page, "Save").click();
  await returnToTab(grandma);
  await expect(heading(grandma, "A puzzle")).toBeVisible();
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
  await page.getByRole("link", { name: "Create a link" }).click();
  await page.getByRole("checkbox", { name: "Ball" }).check();
  await page.getByLabel("Greeting (optional)").fill("Thank you!");
  await backToLeosList(page);
  await page.getByRole("link", { name: "Create a link" }).click();
  await expect(page.getByRole("checkbox", { name: "Ball" })).toBeChecked();
  await expect(page.getByLabel("Greeting (optional)")).toHaveValue("Thank you!");
});

test("an address that leads nowhere says so", async ({ page }) => {
  await openLeosList(page);
  for (const path of ["/nowhere", "/lists/nothing", "/private/nothing"]) {
    await page.goto(path);
    await expect(heading(page, "Nothing here")).toBeVisible();
    await expectAccessible(page);
  }
});
