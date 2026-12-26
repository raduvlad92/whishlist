import { expect, type Page, test } from "@playwright/test";
import {
  addressOf,
  backToLeosList,
  button,
  expectAccessible,
  heading,
  openAddress,
  openLeosList,
  returnToTab,
  signIn,
} from "./page.ts";
import { seedLeo } from "../backend.ts";
import { leo } from "../fixtures/leo.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const reason = (page: Page, name: string) => page.getByRole("radio", { name });
const FAKE = "A shop link looks fake or unsafe";
const PRIVATE = "It shows something private that doesn’t belong here";
const thanks = (page: Page) => page.getByText("Thank you. We’ll look into it.");

/** The support page, for the one person who may use it on a developer's machine. */
async function openSupport(page: Page) {
  await page.goto("/support");
  await signIn(page, "support");
  await expect(heading(page, "Support")).toBeVisible();
}

const section = (page: Page, name: string) => page.getByRole("region", { name });
const rowOf = (page: Page, name: string, publicId: string) =>
  section(page, name).getByRole("listitem").filter({ hasText: publicId });

test("a guest reports a shop, and the link is stopped and opened again", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await button(guest, "Report a problem").press("Enter");
  await expect(heading(guest, "What is wrong with this list?")).toBeFocused();
  await expectAccessible(guest);

  // Nothing is sent without saying what is wrong.
  await button(guest, "Send report").click();
  await expect(guest.getByRole("alert")).toHaveText("Choose what is wrong first.");
  await expect(reason(guest, FAKE)).toBeFocused();
  await reason(guest, FAKE).check();
  await expect(guest.getByRole("alert")).toBeHidden();
  // With a single idea, nobody has to say which one.
  await expect(guest.getByLabel("Which idea is the link on?")).toBeHidden();
  await button(guest, "Send report").press("Enter");
  await expect(thanks(guest)).toBeFocused();
  await expectAccessible(guest);

  const { publicId } = links.class;
  const support = await (await browser.newContext()).newPage();
  await openSupport(support);
  const reported = rowOf(support, "Reported links", publicId);
  await expect(reported).toContainText(`${FAKE} · example.com, toys.example.org`);
  await expect(support.locator("body")).not.toContainText("puzzle");
  await button(support, "Continue deletions").focus();
  await reported.getByRole("button", { name: "Stop this link" }).press("Enter");
  await expect(support.getByText("Stop this link?")).toBeFocused();
  await expectAccessible(support);
  await reported.getByRole("button", { name: "Yes" }).click();
  await expect(support.getByText("The link is stopped.")).toBeFocused();
  await expect(reported).toBeHidden();

  await returnToTab(guest);
  await expect(heading(guest, "This list isn’t available")).toBeVisible();

  const link = page.getByRole("listitem").filter({ hasText: "Class parents" });
  await expect(link).toContainText("Stopped after a report");
  await page.getByRole("link", { name: "Class parents" }).click();
  await expect(page.getByText("We stopped this link")).toBeVisible();
  await expect(page.getByLabel("Address of the link")).toBeHidden();
  await expect(button(page, "Make a new address")).toBeHidden();
  await expect(button(page, "Turn off this link")).toBeVisible();
  await expectAccessible(page);

  const stopped = rowOf(support, "Stopped links", publicId);
  await stopped.getByRole("button", { name: "Open it again" }).click();
  await stopped.getByRole("button", { name: "Yes" }).click();
  await expect(support.getByText("The link works again.")).toBeFocused();
  await expect(page.getByText("We stopped this link")).toBeHidden();
  await expect(button(page, "Make a new address")).toBeVisible();
  await backToLeosList(page);
  await expect(link).not.toContainText("Stopped");
  await guest.goto("about:blank");
  await guest.goto(addressOf(links.class));
  await expect(heading(guest, "One space puzzle")).toBeVisible();
});

test("with several ideas, a report says which one has the link", async ({ page }) => {
  const [puzzle] = leo.wishes;
  const kite = {
    ...puzzle!,
    kind: "exact" as const,
    title: "A kite",
    options: [puzzle!.options[2]!],
  };
  const { links } = await seedLeo({ wishes: [puzzle!, kite] });
  await page.goto(addressOf(links.family));
  await button(page, "Report a problem").click();
  await reason(page, FAKE).check();
  await button(page, "Send report").click();
  const which = page.getByLabel("Which idea is the link on?");
  await expect(which).toBeFocused();
  await expect(page.getByText("Choose the idea with the link.")).toBeVisible();
  await expectAccessible(page);
  await which.selectOption("A kite");
  await expect(page.getByText("Choose the idea with the link.")).toBeHidden();

  // Without a connection, nothing that was chosen is lost.
  await page.route("**/api/reports", (route) => route.abort());
  await button(page, "Send report").press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "We couldn’t send that. Check your connection and try again.",
  );
  await expect(button(page, "Send report")).toBeFocused();
  await expect(which.locator("option:checked")).toHaveText("A kite");
  await page.unroute("**/api/reports");
  const sent = page.waitForRequest("**/api/reports");
  await button(page, "Send report").press("Enter");
  expect((await sent).postDataJSON()).toMatchObject({ reason: "shop_link" });
  await expect(thanks(page)).toBeFocused();
});

test("a report can be left alone", async ({ page }) => {
  const { links } = await seedLeo();
  await page.goto(addressOf(links.leo));
  await button(page, "Report a problem").click();
  await reason(page, PRIVATE).check();
  await reason(page, PRIVATE).press("Escape");
  await expect(button(page, "Report a problem")).toBeFocused();
  await button(page, "Report a problem").click();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await button(page, "Cancel").click();
  await expect(button(page, "Report a problem")).toBeFocused();
});

test("an operator stops a link that somebody told them about", async ({ page }) => {
  const { links } = await seedLeo();
  const { publicId, secret } = links.class;
  await openSupport(page);
  await expectAccessible(page);
  const address = page.getByLabel("Address of a link");
  await address.fill(`https://wishlist.example${addressOf(links.class)}`);
  // What opens the link doesn't stay on the screen.
  await expect(address).toHaveValue(publicId);
  await expect(page.locator("body")).not.toContainText(secret);
  await button(page, "Stop it").click();
  await button(page, "Yes").click();
  await expect(page.getByText("The link is stopped.")).toBeFocused();
  await expect(address).toHaveValue("");
  await expect(rowOf(page, "Stopped links", publicId)).toBeVisible();
  await expect(rowOf(page, "What was done here", publicId).first()).toContainText("Stopped a link");

  await page.getByLabel("ID of a request").fill("no-such-request");
  await button(page, "Look it up").click();
  await expect(page.getByText("No request with this ID failed")).toBeVisible();
});

test("operators see how much the app is used", async ({ page }) => {
  await openSupport(page);
  // Usually, that happens at night.
  await button(page, "Count missing days").press("Enter");
  await expect(page.getByText("The job has started.")).toBeFocused();
  const usage = section(page, "How the app is used");
  await expect(usage.getByRole("row", { name: "Gifts chosen" })).toHaveText(/^Gifts chosen[\d,]+$/);
  await expectAccessible(page);
});

test("for everyone else, the support page doesn't exist", async ({ page }) => {
  const { owner } = await seedLeo();
  await page.goto("/support");
  await signIn(page, owner);
  await expect(heading(page, "Nothing here")).toBeVisible();
});
