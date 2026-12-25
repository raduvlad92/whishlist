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
  returnToTab,
  saveForLinks,
  saveLink,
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

  await page.getByLabel("New idea").fill("A telescope");
  await button(page, "Add").click();
  // Nobody sees it until the organiser says so.
  const news = page.getByText("1 new idea is not in any link yet: A telescope");
  await expect(news).toBeVisible();
  await returnToTab(guest);
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  await expect(heading(guest, "A telescope")).toHaveCount(0);

  await button(page, "Show in Class parents").press("Enter");
  await expect(page.getByText("Shown in Class parents")).toBeVisible();
  await expect(button(page, "Hide in Class parents")).toBeFocused();
  await expect(button(page, "Show in Family")).toBeVisible();
  await expect(news).toHaveCount(0);
  await expect(ideaRow(page, "A telescope")).not.toContainText("Only you see this");
  await expectAccessible(page);
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "One space puzzle")).toBeVisible();
  await expect(heading(grandma, "A telescope")).toHaveCount(0);

  await button(page, "Hide in Class parents").click();
  await expect(button(page, "Show in Class parents")).toBeVisible();
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toHaveCount(0);
});

test("new ideas wait together until somebody decides about them", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await page.getByLabel("New idea").fill("A telescope");
  await button(page, "Add").click();
  await expect(ideaRow(page, "A telescope")).toBeVisible();

  // What was typed goes along to the page with everything else, and so does the first idea.
  await page.getByLabel("New idea").fill("A kite\nA ball");
  await page.getByRole("link", { name: "Add with details" }).click();
  await expect(page.getByLabel("What is it?")).toHaveValue("A kite");
  await button(page, "Save").click();
  await expect(
    page.getByText("2 new ideas are not in any link yet: A telescope, A kite"),
  ).toBeVisible();
  await expect(page.getByLabel("New idea")).toHaveValue("A ball");
  await expectAccessible(page);
  await button(page, "Show these 2 in Family").click();
  await expect(page.getByText("Shown in Family")).toBeVisible();
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(heading(grandma, "A telescope")).toBeVisible();
  await expect(heading(grandma, "A kite")).toBeVisible();

  // The next one starts over, because the others have found their link.
  await button(page, "Add").click();
  await expect(page.getByText("1 new idea is not in any link yet: A ball")).toBeVisible();
  await button(page, "Show in Family").click();
  await expect(page.getByText("Shown in Family")).toBeVisible();

  // Links never show new shops by themselves, so without a tick the idea is only half there.
  await page.getByRole("link", { name: "Add its price or shop" }).click();
  await button(page, "Add a shop link").click();
  await page.getByLabel("Shop link 1").fill("https://shop.example.com/ball");
  await saveForLinks(page);
  await expect(page.getByText("Only part of “A ball” is shown so far.")).toBeVisible();
  await expect(ideaRow(page, "A ball")).toContainText("Only part of it is shown");
  await expectAccessible(page);
  await button(page, "Show in Family").click();
  await expect(ideaRow(page, "A ball")).not.toContainText("Only part of it is shown");

  // Creating or changing a link is a decision about everything on the list.
  await page.getByLabel("New idea").fill("A drum");
  await button(page, "Add").click();
  await expect(page.getByText("1 new idea is not in any link yet: A drum")).toBeVisible();
  await page.getByRole("link", { name: "Family", exact: true }).click();
  await page.getByRole("link", { name: "Change what it shows" }).click();
  await saveLink(page);
  await backToLeosList(page);
  await expect(ideaRow(page, "A drum")).toContainText("Only you see this");
  await expect(page.getByText("1 new idea is not in any link yet: A drum")).toHaveCount(0);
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
  await saveForLinks(page);
  await expect(ideaRow(page, "A puzzle")).toContainText("Saved");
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
