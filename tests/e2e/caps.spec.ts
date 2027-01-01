import { expect, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { withCap, withTelescope } from "../fixtures/leo.ts";
import {
  addressOf,
  addressOn,
  backToLeosList,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openPreview,
  publishLink,
  quickAdd,
  returnToTab,
  showIdeas,
  shownTo,
  showOptions,
  signIn,
  startSharing,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const box = (page: Page, name: string | RegExp) => page.getByRole("checkbox", { name });
const highest = (page: Page) => page.getByLabel("Highest price in EUR");

/** Leo's list with a telescope fund, opened by its organiser. The class link stops at 15 euros. */
async function openCappedList(page: Page) {
  const seeded = await seedLeo({ ...withTelescope, shares: withCap.shares });
  await page.goto(`/lists/${seeded.listId}`);
  await signIn(page, seeded.owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  return seeded;
}

test("a link leaves out what costs more than its highest price", async ({ page, browser }) => {
  await openCappedList(page);
  await startSharing(page);
  await showOptions(page);
  await page.getByLabel("Name of the link").fill("Neighbours");
  await showIdeas(page);
  await expect(box(page, "A telescope fund")).toBeChecked();

  await highest(page).fill("a lot");
  await publishLink(page);
  await expect(highest(page)).toBeFocused();
  await expect(highest(page)).toHaveAttribute("aria-invalid", "true");
  await highest(page).fill("5");
  // Nobody should feel asked for a big contribution, so that needs a tick of its own.
  await expect(box(page, "A telescope fund")).not.toBeChecked();
  await publishLink(page);
  await expect(page.getByText("Nothing you selected is within the highest price.")).toBeVisible();
  await expect(box(page, "Moon")).toBeDisabled();
  await expectAccessible(page);

  await highest(page).fill("11.50");
  // What was ticked before is back, as far as it fits.
  await expect(box(page, "Moon")).toBeChecked();
  await expect(box(page, "toys.example.org")).toBeChecked();
  await expect(box(page, "example.com")).toBeDisabled();
  await expect(box(page, "Galaxy")).toBeDisabled();
  await expect(box(page, "Galaxy")).not.toBeChecked();
  await expect(box(page, /^Galaxy\s+Costs too much for this link\s+€28$/)).toBeVisible();
  await expect(page.getByText("1 of 2 selected")).toBeVisible();
  await expect(button(page, "Select none")).toBeVisible();
  await expectAccessible(page);

  await openPreview(page);
  await expect(page.getByRole("article", { name: "One space puzzle" })).toContainText("€11");
  await expect(page.getByRole("article", { name: "A telescope fund" })).toHaveCount(0);
  await publishLink(page);
  await expect(page.getByText("Shows nothing that costs more than €11.50.")).toBeVisible();
  const guest = await openAddress(browser, await addressOn(page));
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  const seen = await guest.content();
  for (const secret of ["Mars", "Galaxy", "telescope", "€12", "11.50", "highest"]) {
    expect(seen).not.toContain(secret);
  }

  await backToLeosList(page);
  await expect(page.getByText("For gift givers · 1 of 2 ideas · up to €11.50")).toBeVisible();
  // The organiser set that price, so nothing else has to remind them of it.
  await expect(ideaRow(page, "One space puzzle")).not.toContainText("for now");
  await expectAccessible(page);
});

test("a link for the person themselves has no highest price", async ({ page }) => {
  await openCappedList(page);
  await startSharing(page);
  await showOptions(page);
  await highest(page).fill("5");
  await page.getByRole("radio", { name: /^Leo/ }).check();
  await expect(highest(page)).toHaveCount(0);
  await showIdeas(page);
  await expect(box(page, "Galaxy")).toBeChecked();
});

test("something that gets too expensive is left out until its price fits again", async ({
  page,
  browser,
}) => {
  const { links } = await openCappedList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  const mars = guest.getByRole("button", { name: "I’ll get this: Mars" });
  await expect(mars).toBeVisible();
  const priceOfMars = page
    .getByRole("group", { name: "Option 2" })
    .getByLabel("Price in EUR", { exact: true });

  await openIdea(page, "One space puzzle");
  await expect(shownTo(page, "Class parents")).toBeChecked();
  await priceOfMars.fill("16");
  await button(page, "Save").click();
  await expect(ideaRow(page, "One space puzzle")).toContainText(
    "Only partly shown to Class parents for now",
  );
  await expectAccessible(page);
  await returnToTab(guest);
  await expect(mars).toHaveCount(0);
  await expect(heading(guest, "One space puzzle")).toBeVisible();

  await page.getByRole("link", { name: "Class parents" }).click();
  await expect(heading(page, "Left out for now")).toBeVisible();
  await expect(page.getByText("One space puzzle · Mars")).toBeVisible();
  await expectAccessible(page);

  await backToLeosList(page);
  await openIdea(page, "One space puzzle");
  await priceOfMars.fill("14");
  await button(page, "Save").click();
  await expect(ideaRow(page, "One space puzzle")).toContainText("Saved");
  await expect(ideaRow(page, "One space puzzle")).not.toContainText("for now");
  await returnToTab(guest);
  await expect(mars).toBeVisible();
});

test("an idea without a price can't join a link with a highest price", async ({ page }) => {
  await openCappedList(page);
  await quickAdd(page).fill("A football");
  await button(page, "Add").click();
  await expect(button(page, "Show to Family")).toBeVisible();
  await expect(page.getByText("Hidden from Class parents: the price is missing")).toBeVisible();
  await expect(button(page, "Show to Class parents")).toHaveCount(0);
  await expectAccessible(page);

  await openIdea(page, "A football");
  await expect(page.getByText("Class parents can’t see this")).toBeVisible();
  await expect(shownTo(page, "Class parents")).toHaveCount(0);
  await expectAccessible(page);
  await page.getByLabel("Price in EUR").fill("9");
  await shownTo(page, "Class parents").check();
  await button(page, "Save").click();
  await expect(ideaRow(page, "A football")).toContainText("Saved");
  await openIdea(page, "A football");
  await expect(shownTo(page, "Class parents")).toBeChecked();
  await expect(shownTo(page, "Family")).not.toBeChecked();
});
