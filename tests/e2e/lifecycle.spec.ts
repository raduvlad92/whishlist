import { expect, type Page, test } from "@playwright/test";
import { api } from "../../convex/_generated/api.js";
import { ownerClient } from "../backend.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRows,
  openAddress,
  openLeosList,
  returnToTab,
  signIn,
  someone,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const { lists } = api.owner;
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const card = (page: Page, title: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: link(page, title) });
const status = (page: Page, hasText: string) => page.getByRole("status").filter({ hasText });
const titles = (page: Page) => page.getByRole("main").getByRole("listitem").getByRole("heading");

/** Saves lists for Leo without going through the form. The dates are never close to today. */
async function save(owner: string, dates: Record<string, string | null>) {
  const client = await ownerClient(owner);
  await client.mutation(api.owner.account.ensure, {});
  const ids: Record<string, string> = {};
  for (const [title, occasionDate] of Object.entries(dates)) {
    ids[title] = await client.mutation(lists.create, {
      draftKey: title,
      list: { title, profileName: "Leo", occasionDate, currency: "EUR", theme: "calm" },
      wishes: ["Ball", "Kite"],
    });
  }
  return { client, ids };
}

test("what comes next is at the top, and old lists can be found", async ({ page }) => {
  const owner = someone();
  const { client, ids } = await save(owner, {
    "Leo turns three": "2021-03-14",
    "Leo turns four": "2022-03-14",
    "Leo turns ninety": "2108-03-14",
    "Rainy days": null,
    "Leo turns eighty": "2098-03-14",
  });
  await page.goto("/lists");
  await signIn(page, owner);
  await expect(titles(page)).toHaveText([
    "Leo turns eighty",
    "Leo turns ninety",
    "Rainy days",
    "Leo turns four",
    "Leo turns three",
  ]);
  await expect(card(page, "Leo turns four")).toContainText("The day has passed. Is it over?");
  await expect(card(page, "Leo turns eighty")).not.toContainText("The day has passed");
  // There is nothing to search or to look back on yet.
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(link(page, "Archive")).toHaveCount(0);
  await expectAccessible(page);

  await client.mutation(lists.close, { listId: ids["Leo turns three"]!, archive: true });
  await client.mutation(lists.close, { listId: ids["Leo turns four"]!, archive: false });
  await save(owner, { "Moving in": null, "Name day": "2090-11-10" });
  await expect(titles(page)).toHaveText([
    "Name day",
    "Leo turns eighty",
    "Leo turns ninety",
    /Moving in|Rainy days/,
    /Moving in|Rainy days/,
    "Leo turns four",
  ]);
  await expect(card(page, "Leo turns four")).toContainText(/Closed on /);
  await expectAccessible(page);

  await page.getByLabel("Find a list").fill("leo turns");
  await expect(titles(page)).toHaveText(["Leo turns eighty", "Leo turns ninety", "Leo turns four"]);
  await page.getByLabel("Find a list").fill("wedding");
  await expect(page.getByText("No list matches.")).toBeVisible();
  await expect(titles(page)).toHaveCount(0);

  await link(page, "Archive").click();
  await expect(heading(page, "Archive")).toBeFocused();
  await expect(titles(page)).toHaveText(["Leo turns three"]);
  await expectAccessible(page);
});

test("a list whose day has passed is closed, archived and used again", async ({ page }) => {
  const owner = someone();
  const { ids } = await save(owner, { "Leo turns four": "2022-03-14" });
  await page.goto(`/lists/${ids["Leo turns four"]}`);
  await signIn(page, owner);
  await expect(heading(page, "The day has passed. Is it over?")).toBeVisible();
  await button(page, "Close this list").click();
  await expect(page.getByText("Close this list for good?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Keep it open").click();
  await expect(button(page, "Close this list")).toBeFocused();
  await expect(link(page, "Add with details")).toBeVisible();

  await button(page, "Close this list").click();
  await button(page, "Yes, close it").click();
  await expect(page.getByText(/^Closed on /)).toBeVisible();
  await expect(heading(page, "Leo turns four")).toBeFocused();
  await expect(heading(page, "Kite")).toBeVisible();
  await expect(link(page, "Add with details")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Remove|order|Close/ })).toHaveCount(0);
  await expectAccessible(page);

  // By keyboard, because Safari does not focus a button that is tapped.
  await button(page, "Move to the archive").press("Enter");
  await expect(status(page, "This list is in the archive.")).toBeVisible();
  await expect(button(page, "Take out of the archive")).toBeFocused();
  await button(page, "Take out of the archive").press("Enter");
  await expect(status(page, "This list is back among your lists.")).toBeVisible();

  await link(page, "Copy this list").click();
  await expect(heading(page, "Copy this list")).toBeFocused();
  await expect(page.getByLabel("Date (optional)")).toHaveValue(/^20\d\d-03-14$/);
  await expectAccessible(page);
  await page.getByLabel("Name of the list").fill(" ");
  await button(page, "Create the copy").click();
  await expect(page.getByLabel("Name of the list")).toBeFocused();
  await page.getByLabel("Name of the list").fill("Leo turns five");
  await page.getByLabel("Date (optional)").fill("2099-03-14");
  await button(page, "Select none").click();
  await page.getByLabel("Kite").check();
  await button(page, "Create the copy").click();

  await expect(heading(page, "Leo turns five")).toBeFocused();
  await expect(page.getByText("For Leo", { exact: true })).toBeVisible();
  await expect(page.getByText("March 14, 2099")).toBeVisible();
  await expect(page.getByText("Nobody else can see this list yet.")).toBeVisible();
  await expect(ideaRows(page).getByRole("link")).toHaveText(["Kite"]);
  await expect(link(page, "Add with details")).toBeVisible();
});

test("closing a shared list ends it for guests, who keep their receipt", async ({
  browser,
  page,
}) => {
  const { listId, wish, links } = await openLeosList(page);
  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();

  // Nothing here may say that a gift was chosen.
  await button(page, "Close this list").click();
  await expect(
    page.getByText(/^Every link stops working at once\. Guests can look up/),
  ).toBeVisible();
  await expectAccessible(page);
  // A second tab was in the middle of a change.
  const editing = await page.context().newPage();
  await editing.goto(`/lists/${listId}/wishes/${wish.id}`);
  await expect(editing.getByLabel("What is it?")).toHaveValue("One space puzzle");
  await button(page, "Close and archive").click();
  await expect(status(page, "This list is in the archive.")).toBeVisible();
  await expect(heading(page, "Links")).toHaveCount(0);

  await expect(editing.getByText(/^Closed on /)).toBeVisible();
  for (const path of ["edit", "wishes/new", "order", "links/new"]) {
    await editing.goto(`/lists/${listId}/${path}`);
    await expect(editing.getByText(/^Closed on /)).toBeVisible();
    await expect(editing).toHaveURL(`/lists/${listId}`);
  }

  await returnToTab(guest);
  await expect(heading(guest, "This list isn’t available")).toBeVisible();
  await guest.getByRole("link", { name: "My gifts" }).click();
  await expect(guest.getByText("Mars", { exact: true })).toBeVisible();
  await expect(guest.getByText(/^The organiser closed this list/)).toBeVisible();
  await expect(guest.getByRole("button")).toHaveCount(0);
  await expectAccessible(guest);

  const stranger = await openAddress(browser, addressOf(links.family));
  await expect(heading(stranger, "This list isn’t available")).toBeVisible();
});
