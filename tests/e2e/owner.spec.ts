import { expect, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { leo, simpleWish } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  holdEnter,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  quickAdd,
  pickKind,
  returnToTab,
  save,
  showOptions,
  signIn,
  someone,
  startList,
} from "./page.ts";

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
  await expect(
    page.getByText("Not saved yet. Until then, it stays on this device for up to 24 hours."),
  ).toBeVisible();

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
  await page.getByRole("link", { name: "Start a new list" }).click();
  await expect(heading(page, "Start a new list")).toBeFocused();
  await expect(page.getByLabel("Name of the list")).toHaveValue("");
  await expectAccessible(page);
  // The start page is for people who do not know this yet.
  await page.goto("/");
  await expect(heading(page, "My lists")).toBeVisible();
});

test("a draft left by someone else is never saved without asking", async ({ page, context }) => {
  await startList(page);
  await page.close();

  const next = await context.newPage();
  await next.goto("/sign-in");
  await signIn(next, someone());
  await expect(heading(next, "Start your first list")).toBeVisible();
  await expect(button(next, "Save list")).toBeVisible();
  await expect(next.getByLabel("Name of the list")).toHaveValue("Leo turns eight");
  await button(next, "Discard").click();
  await expect(next.getByLabel("Name of the list")).toHaveValue("");
  await next.reload();
  await expect(heading(next, "Start your first list")).toBeVisible();
  await expect(next.getByLabel("Name of the list")).toHaveValue("");
  await expectAccessible(next);
});

test("ideas can be added, edited and removed", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await expect(heading(page, "What would Leo like?")).toBeFocused();
  await page.getByLabel("What is it?").fill("A football");
  await page.getByLabel("Price in EUR").fill("a lot");
  await button(page, "Save").click();
  await expect(page.getByLabel("Price in EUR")).toBeFocused();
  await expect(page.getByText("Write it like 12.50.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Price in EUR").fill("12,50");
  await button(page, "Save").click();
  // Back on the list, at the idea that was just saved.
  const row = ideaRow(page, "A football");
  await expect(row).toContainText("€12.50");
  await expect(row).toContainText("Saved");
  await expect(row.getByRole("link")).toBeFocused();
  await expectAccessible(page);

  // Coming back later, that is no news any more.
  await openIdea(page, "One space puzzle");
  await page.goBack();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("Saved");

  await openIdea(page, "A football");
  await pickKind(page, "Any one of these");
  await page.getByLabel("Option 1", { exact: true }).last().fill("Red");
  await button(page, "Save").click();
  await expect(page.getByText("Name this option.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Option 2", { exact: true }).last().fill("Blue");
  await button(page, "Save").click();
  await expect(row).toContainText("Any one of these · Red, Blue");

  // A key held too long must not also confirm.
  await openIdea(page, "A football");
  await holdEnter(button(page, "Remove this idea"));
  await expect(page.getByText("Remove this idea?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Keep it").click();
  await expect(button(page, "Remove this idea")).toBeFocused();
  await button(page, "Remove this idea").click();
  await button(page, "Yes, remove it").click();
  await expect(heading(page, "Leo's birthday")).toBeFocused();
  await expect(row).toHaveCount(0);
  await expect(page.getByText("A football was removed.")).toBeVisible();
});

test("shop links are checked before they are saved", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill("A football");
  const first = page.getByLabel("Link from a shop", { exact: true });
  await expect(button(page, "Another shop")).toHaveCount(0);
  await first.fill("http://www.example.com/football");
  await button(page, "Save").click();
  await expect(page.getByText("Paste the whole link. It starts with https://.")).toBeVisible();
  await expect(first).toBeFocused();
  await expectAccessible(page);

  await first.fill("https://www.example.com/football?size=5&utm_source=chat");
  await button(page, "Another shop").click();
  const second = page.getByLabel("Shop link 2", { exact: true });
  await expect(second).toBeFocused();
  await second.fill("https://www.example.com/football?size=5");
  await button(page, "Save").click();
  await expect(page.getByText("You already added this link.")).toBeVisible();
  await second.fill("https://toys.example.org/football");
  await page.getByLabel("Price there, if different").last().fill("9,50");
  // One that was added and left empty does not get in the way.
  await button(page, "Another shop").click();
  await button(page, "Save").click();
  await expect(ideaRow(page, "A football")).toContainText("example.com, toys.example.org");
  await expectAccessible(page);

  await openIdea(page, "A football");
  await expect(first).toHaveValue("https://www.example.com/football?size=5");
  await expect(page.getByLabel("Price there, if different").last()).toHaveValue("9.50");
  await button(page, "Remove shop link 1").click();
  await expect(button(page, "Another shop")).toBeFocused();
  await expect(first).toHaveValue("https://toys.example.org/football");
  await button(page, "Save").click();
  await expect(ideaRow(page, "A football")).toContainText("toys.example.org");
  await expect(ideaRow(page, "A football")).not.toContainText("example.com");
});

test("list details can be edited", async ({ page }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Edit list details" }).click();
  await page.getByLabel("Name of the list").fill("Leo turns eight");
  await page.getByLabel("Date", { exact: true }).fill("2027-05-14");
  await page.getByLabel("Currency").selectOption("RON");
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Leo turns eight")).toBeVisible();
  await expect(page.getByText("For Leo", { exact: true })).toBeVisible();
  await expect(page.getByText("May 14, 2027")).toBeVisible();
});

test("one pasted link opens the form of an idea, and fills it in", async ({ page }) => {
  await openLeosList(page);
  await quickAdd(page).fill("https://toys.example/products/space-rocket");
  await button(page, "Add").click();
  await expect(heading(page, "What would Leo like?")).toBeFocused();
  const name = page.getByLabel("What is it?");
  await expect(name).toHaveValue("Space rocket, from the shop", { timeout: 15_000 });
  await expect(page.getByLabel("Price in EUR")).toHaveValue("19.99");

  // The same happens to a link that lands where the name belongs.
  await page.getByRole("link", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "Add with details" }).click();
  await name.fill("https://toys.example/products/silver-ring");
  await expect(page.getByLabel("Link from a shop")).toHaveValue(/silver-ring$/);
  await expect(name).toHaveValue("Silver ring, from the shop", { timeout: 15_000 });
  await showOptions(page);
  await page.getByLabel("Details", { exact: true }).fill("Size 54");
  await save(page);
  await expect(ideaRow(page, "Silver ring, from the shop")).toContainText("Size 54");
});

test("two open tabs never overwrite each other silently", async ({ page, context }) => {
  await openLeosList(page);
  await openIdea(page, "One space puzzle");
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel("What is it?")).toHaveValue("One space puzzle");

  await page.getByLabel("What is it?").fill("A space puzzle");
  await save(page);
  await expect(ideaRow(page, "A space puzzle")).toBeVisible();
  await other.getByLabel("What is it?").fill("Any space puzzle");
  await button(other, "Save").click();
  await expect(other.getByRole("alert")).toContainText("This was changed somewhere else");
  await expectAccessible(other);
  await button(other, "Load the latest version").click();
  await expect(other.getByLabel("What is it?")).toHaveValue("A space puzzle");
  await other.getByLabel("What is it?").fill("Any space puzzle");
  await save(other);
  await expect(ideaRow(other, "Any space puzzle")).toBeVisible();
  await expect(ideaRow(page, "Any space puzzle")).toBeVisible();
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

test("a guest hears about a removed idea, and the organiser learns nothing", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  const before = await page.locator("main").innerHTML();
  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: Mars" }).click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  expect(await page.locator("main").innerHTML()).toBe(before);

  await openIdea(page, "One space puzzle");
  await button(page, "Remove this idea").click();
  await button(page, "Yes, remove it").click();
  await expect(page.getByText("No ideas yet. Add the first one.")).toBeVisible();
  await returnToTab(guest);
  await expect(
    guest.getByText("This idea was withdrawn. Check with the organiser before buying."),
  ).toBeVisible();
  await expect(guest.getByText("Mars", { exact: true })).toBeVisible();
  await expectAccessible(guest);
});

test("an idea without any details can be chosen by its name", async ({ browser }) => {
  const { links } = await seedLeo({
    wishes: [simpleWish("A football")],
    shares: { ...leo.shares, class: { ...leo.shares.class, optionLabels: [""] } },
  });
  const guest = await openAddress(browser, addressOf(links.class));
  await guest.getByRole("button", { name: "I’ll get this: A football" }).click();
  await expect(guest.getByRole("status")).toHaveText(
    "A football is reserved for you. You still need to buy it.",
  );
  await expectAccessible(guest);
});
