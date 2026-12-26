import { expect, type Page, test } from "@playwright/test";
import { internal } from "../../convex/_generated/api.js";
import { guestWishes, openLink, runMutation, seedLeo } from "../backend.ts";
import { withTelescope } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  returnToTab,
  signIn,
  startIdea,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const FUND = "A telescope fund";
const fund = (page: Page) => page.getByRole("article", { name: FUND });
const chipIn = (page: Page) => button(page, `I’ll chip in: ${FUND}`);
const amount = (page: Page) => page.getByLabel("Your part in EUR");
const status = (page: Page) => page.getByRole("status");

/** Pledges as another guest would, but without a browser. */
async function pledgeElsewhere(link: Parameters<typeof openLink>[0], euros: number) {
  const guest = await openLink(link);
  const wish = guestWishes(guest.list).find(({ title }) => title === FUND)!;
  expect((await guest.pledge(wish.id, euros * 100, wish.view)).status).toBe(200);
}

test("a family chips in for one gift without going over its target", async ({ browser }) => {
  const { links } = await seedLeo(withTelescope);
  const maria = await openAddress(browser, addressOf(links.family));
  const grandma = await openAddress(browser, addressOf(links.family));
  await expect(fund(maria)).toContainText("Target €120");
  await expect(fund(grandma)).toContainText("Target €120");

  await chipIn(maria).press("Enter");
  await expect(amount(maria)).toBeFocused();
  await expect(fund(maria)).toContainText("No money moves here.");
  await button(maria, "Pledge").click();
  await expect(maria.getByText("Enter an amount.")).toBeVisible();
  await expect(amount(maria)).toBeFocused();
  await expectAccessible(maria);
  // Going back leads to where it started.
  await amount(maria).press("Escape");
  await expect(chipIn(maria)).toBeFocused();
  await chipIn(maria).press("Enter");
  await amount(maria).fill("70");
  await amount(maria).press("Enter");
  await expect(status(maria)).toHaveText(
    "You pledged €70. No money moves here. Arrange payment directly with the organiser.",
  );
  await expect(heading(maria, FUND)).toBeFocused();
  await expect(fund(maria)).toContainText("€50 still missing");
  await expectAccessible(maria);

  await returnToTab(grandma);
  await expect(fund(grandma)).toContainText("€50 still missing");
  await expect(fund(grandma)).not.toContainText("€70");
  await chipIn(grandma).click();
  await amount(grandma).fill("60");
  await button(grandma, "Pledge").click();
  await expect(grandma.getByText("You can pledge up to €50.")).toBeVisible();
  await expectAccessible(grandma);

  // Maria adds to it while Grandma is still thinking.
  await button(maria, "Change the amount").press("Enter");
  await expect(amount(maria)).toHaveValue("70");
  await amount(maria).fill("90");
  await expectAccessible(maria);
  await button(maria, "Save").click();
  await expect(fund(maria)).toContainText("You pledged €90");
  await amount(grandma).fill("50");
  await button(grandma, "Pledge").click();
  await expect(status(grandma)).toHaveText(
    "That’s more than is still missing. Nothing was changed.",
  );
  await expect(grandma.getByText("You can pledge up to €30.")).toBeVisible();
  await amount(grandma).fill("30");
  await button(grandma, "Pledge").click();
  await expect(fund(grandma)).toContainText("You pledged €30");
  await expect(fund(grandma)).toContainText("Fully pledged");
  await expectAccessible(grandma);

  const late = await openAddress(browser, addressOf(links.family));
  await expect(fund(late)).toHaveText(/Fully pledged/);
  await expect(late.getByText("1 of 2 still available")).toBeVisible();
  await expectAccessible(late);

  await button(maria, "I changed my mind").press("Enter");
  await expect(maria.getByText("Take back your pledge?")).toBeFocused();
  await expectAccessible(maria);
  await button(maria, "Yes, take it back").click();
  await expect(status(maria)).toHaveText("Your pledge no longer counts.");
  await expect(fund(maria)).toContainText("€90 still missing");
  await expect(chipIn(maria)).toBeVisible();

  await grandma.getByRole("link", { name: "My gifts" }).click();
  await expect(fund(grandma)).toContainText("You pledged €30");
  await expect(fund(grandma)).toContainText("€90 still missing");
  await expectAccessible(grandma);
  await button(grandma, "Change the amount").click();
  await amount(grandma).fill("120");
  await button(grandma, "Save").click();
  await expect(fund(grandma)).toContainText("Fully pledged");
});

test("without the link, a pledge can only become smaller", async ({ browser }) => {
  const { links } = await seedLeo(withTelescope);
  const maria = await openAddress(browser, addressOf(links.family));
  await chipIn(maria).click();
  await amount(maria).fill("50");
  await button(maria, "Pledge").click();
  await expect(fund(maria)).toContainText("You pledged €50");
  const { publicId } = links.family;
  await runMutation(internal.testing.setShare, { publicId, state: "revoked" });

  await maria.goto("/my-gifts");
  await button(maria, "Change the amount").click();
  await amount(maria).fill("60");
  await button(maria, "Save").click();
  await expect(maria.getByText("You can pledge up to €50.")).toBeVisible();
  await expect(maria.locator("body")).not.toContainText("still missing");
  await amount(maria).fill("40");
  await button(maria, "Save").click();
  await expect(fund(maria)).toContainText("You pledged €40");
});

test("an organiser asks for contributions", async ({ page }) => {
  await openLeosList(page);
  await startIdea(page, FUND, "Chip in together");
  await expect(button(page, "Add a shop link")).toHaveCount(0);
  await button(page, "Save").click();
  await expect(page.getByText("Say how much is needed in total.")).toBeVisible();
  await expect(page.getByLabel("Target in EUR")).toBeFocused();
  await expectAccessible(page);
  await page.getByLabel("Target in EUR").fill("120");
  await button(page, "Save").click();
  await expect(ideaRow(page, FUND)).toContainText("Target €120");
  await expectAccessible(page);

  // Nobody has seen it yet, so its target is a price like any other.
  await openIdea(page, FUND);
  await page.getByLabel("Target in EUR").fill("150");
  await button(page, "Save").click();
  await expect(ideaRow(page, FUND)).toContainText("Target €150");
});

test("changing a shared target shows what was pledged only after a warning", async ({ page }) => {
  const { links, listId, owner } = await seedLeo(withTelescope);
  await pledgeElsewhere(links.family, 70);
  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await openIdea(page, FUND);
  await expect(page.getByLabel("Target in EUR")).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole("link", { name: "Change the target" }).click();
  await expect(heading(page, "Show how much has been pledged?")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("€70");
  await expectAccessible(page);
  await button(page, "Show the total").click();
  await expect(page.getByText("Pledged so far: €70")).toBeFocused();
  await page.getByLabel("Target in EUR").fill("60");
  await button(page, "Save").click();
  await expect(page.getByText("Enter at least €70.")).toBeVisible();
  await expect(page.getByLabel("Target in EUR")).toBeFocused();
  await expectAccessible(page);

  await pledgeElsewhere(links.family, 20);
  await expect(page.getByText("Pledged so far: €90")).toBeVisible();
  await page.getByLabel("Target in EUR").fill("90");
  await button(page, "Save").click();
  await expect(heading(page, "Edit idea")).toBeVisible();
  // With enough room, the preview beside the form shows it as well.
  await expect(page.locator("form").getByText("Target €90")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Pledged");
});
