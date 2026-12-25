import { type Browser, expect, type Page, test } from "@playwright/test";
import { randomSecret } from "../../shared/crypto.ts";
import { seedLeo } from "../backend.ts";
import { leo, type Link } from "../fixtures/leo.ts";
import { expectAccessible } from "./page.ts";

const someone = () => `maria-${randomSecret().slice(0, 8)}`;
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function signIn(page: Page, name: string) {
  await page.getByLabel("Local sign-in: any name").fill(name);
  await button(page, "Sign in").click();
}

async function startList(page: Page) {
  await page.goto("/");
  await page.getByLabel("Who is it for?").fill("Leo");
  await page.getByLabel("Name of the list").fill("Leo turns eight");
  await page.getByLabel("First ideas (optional)").fill("LEGO fire station\n\n  A football ");
}

/** Leo's list, opened by its organiser. */
async function openLeosList(page: Page) {
  const seeded = await seedLeo();
  await page.goto(`/lists/${seeded.listId}`);
  await signIn(page, seeded.owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  return seeded;
}

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("a list started without an account survives a refresh and is saved once", async ({ page }) => {
  await page.goto("/");
  await button(page, "Sign in to save").click();
  await expect(page.getByLabel("Who is it for?")).toBeFocused();
  await expect(page.getByText("Say who it is for.")).toBeVisible();
  await expectAccessible(page);

  await startList(page);
  await page.reload();
  await expect(page.getByLabel("Name of the list")).toHaveValue("Leo turns eight");
  await expect(page.getByText("Only on this device, for up to 24 hours.")).toBeVisible();

  await button(page, "Sign in to save").click();
  await expect(heading(page, "Sign in")).toBeFocused();
  await expectAccessible(page);
  await signIn(page, someone());
  await expect(heading(page, "Leo turns eight")).toBeVisible();
  await expect(heading(page, "LEGO fire station")).toBeVisible();
  await expect(heading(page, "A football")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/lists");
  await expect(page.getByRole("link", { name: "Leo turns eight" })).toHaveCount(1);
  await expectAccessible(page);
  await page.goto("/");
  await expect(page.getByLabel("Name of the list")).toHaveValue("");
});

test("a draft left by someone else is never saved without asking", async ({ page, context }) => {
  await startList(page);
  await page.close();

  const next = await context.newPage();
  await next.goto("/sign-in");
  await signIn(next, someone());
  await expect(next.getByText("You haven’t saved a list yet.")).toBeVisible();
  await next.goto("/");
  await expect(button(next, "Save list")).toBeVisible();
  await expect(next.getByLabel("Name of the list")).toHaveValue("Leo turns eight");
  await button(next, "Discard").click();
  await expect(next.getByLabel("Name of the list")).toHaveValue("");
  await next.goto("/lists");
  await expect(next.getByText("You haven’t saved a list yet.")).toBeVisible();
});

test("ideas can be added, edited and removed", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add an idea" }).click();
  await expect(heading(page, "Add an idea")).toBeFocused();
  await page.getByLabel("What is it?").fill("A football");
  await page.getByLabel("Price in EUR").fill("a lot");
  await button(page, "Save").click();
  await expect(page.getByLabel("Price in EUR")).toBeFocused();
  await expect(page.getByText("Write it like 12.50.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Price in EUR").fill("12,50");
  await button(page, "Save").click();
  await expect(page.getByText("€12.50")).toBeVisible();

  await page.getByRole("link", { name: "Edit A football" }).click();
  await page.getByRole("radio", { name: /^Any one of these/ }).check();
  await page.getByLabel("Option 1", { exact: true }).last().fill("Red");
  await button(page, "Save").click();
  await expect(page.getByText("Name this option.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Option 2", { exact: true }).last().fill("Blue");
  await button(page, "Save").click();
  await expect(page.getByText("Red · €12.50")).toBeVisible();
  await expect(page.getByText("Blue", { exact: true })).toBeVisible();

  await button(page, "Remove A football").click();
  await expect(button(page, "Yes, remove it")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Keep it").click();
  await expect(button(page, "Remove A football")).toBeFocused();
  await button(page, "Remove A football").click();
  await button(page, "Yes, remove it").click();
  await expect(heading(page, "A football")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("A football was removed.");
  await expect(heading(page, "Ideas")).toBeFocused();
});

test("list details can be edited", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Edit list details" }).click();
  await page.getByLabel("Name of the list").fill("Leo turns eight");
  await page.getByLabel("Date (optional)").fill("2027-05-14");
  await page.getByLabel("Currency").selectOption("RON");
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Leo turns eight")).toBeVisible();
  await expect(page.getByText(/For Leo · .*2027/)).toBeVisible();
});

test("two open tabs never overwrite each other silently", async ({ page, context }) => {
  await openLeosList(page);
  const edit = async (tab: Page, title: string) => {
    await tab.getByLabel("What is it?").fill(title);
    await button(tab, "Save").click();
  };
  await page.getByRole("link", { name: "Edit One space puzzle" }).click();
  // Its type is fixed, because Leo's list has already been shared.
  await expect(page.getByRole("radio", { name: /^Exactly this/ })).toBeDisabled();
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel("What is it?")).toHaveValue("One space puzzle");

  await edit(page, "A space puzzle");
  await expect(heading(page, "A space puzzle")).toBeVisible();
  await edit(other, "Any space puzzle");
  await expect(other.getByRole("alert")).toContainText("This was changed somewhere else");
  await expectAccessible(other);
  await button(other, "Load the latest version").click();
  await expect(other.getByLabel("What is it?")).toHaveValue("A space puzzle");
  await edit(other, "Any space puzzle");
  await expect(heading(other, "Any space puzzle")).toBeVisible();
  await expect(heading(page, "Any space puzzle")).toBeVisible();
});

test("an address leads to its own account's data only", async ({ page }) => {
  const { listId } = await seedLeo();
  await page.goto(`/lists/${listId}/edit`);
  await expect(heading(page, "Sign in")).toBeVisible();
  await signIn(page, someone());
  await expect(heading(page, "Nothing here")).toBeVisible();
  await expect(page).toHaveURL(`/lists/${listId}/edit`);
  expect(await page.content()).not.toContain("Leo");
  await expectAccessible(page);
});

/** Opens a link in a separate browser. */
async function openAsGuest(browser: Browser, { publicId, secret }: Link) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/g/${publicId}#${secret}`);
  return page;
}

test("a guest hears about a removed idea, and the organiser learns nothing", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const before = await page.locator("main").innerHTML();
  const guest = await openAsGuest(browser, links.class);
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  expect(await page.locator("main").innerHTML()).toBe(before);

  await button(page, "Remove One space puzzle").click();
  await button(page, "Yes, remove it").click();
  await expect(page.getByText("No ideas yet. Add the first one.")).toBeVisible();
  await guest.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(
    guest.getByText("This idea was withdrawn. Check with the organiser before buying."),
  ).toBeVisible();
  await expect(guest.getByText("Mars · €15.00")).toBeVisible();
  await expectAccessible(guest);
});

test("an idea without any details can be chosen by its name", async ({ browser }) => {
  const options = [{ label: "", price: null }];
  const { links } = await seedLeo({
    wishes: [{ kind: "exact", title: "A football", note: null, options }],
    shares: { ...leo.shares, class: { ...leo.shares.class, optionLabels: [""] } },
  });
  const guest = await openAsGuest(browser, links.class);
  await guest.getByRole("button", { name: "I’ll get this: A football" }).click();
  await expect(guest.getByRole("status")).toHaveText(
    "A football is reserved for you. You still need to buy it.",
  );
  await expectAccessible(guest);
});
