import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addressOf,
  addressOn,
  backToLeosList,
  button,
  createLink,
  expectAccessible,
  expectNothingToChoose,
  heading,
  openAddress,
  openLeosList,
  openPreview,
  publishLink,
  quickAdd,
  returnToTab,
  save,
  shop,
  showIdeas,
  showOptions,
  signIn,
  someone,
  startList,
  startSharing,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const box = (page: Page, name: string) => page.getByRole("checkbox", { name });
const option = (page: Page, name: string) =>
  page.getByRole("button", { name: `I’ll get this: ${name}` });
/** With a single option, there is nothing to tell apart, so the button names the idea. */
const puzzle = (page: Page) => option(page, "One space puzzle");
const reserved = (page: Page) => page.getByText("Reserved for you", { exact: true });

async function openAsGuest(browser: Browser, address: string) {
  const page = await openAddress(browser, address);
  await expect(heading(page, "One space puzzle")).toBeVisible();
  return page;
}

test("one press is enough to share a list, and new ideas follow", async ({ page, browser }) => {
  await page.addInitScript(() => {
    // Browsers differ in what a test may do with the real clipboard.
    const write = async ([item]: ClipboardItem[]) => {
      const copied = await (await item!.getType("text/plain")).text();
      Object.assign(globalThis, { copied });
    };
    Object.defineProperty(navigator, "clipboard", { value: { write } });
    delete (Navigator.prototype as Partial<Navigator>).share;
  });
  await openLeosList(page);
  await startSharing(page);
  await expect(heading(page, "Who do you want to share with?")).toBeFocused();
  await expect(page.getByRole("radio", { name: "Family and friends" })).toBeChecked();
  await expect(page.getByRole("button", { name: /^1 idea/ })).toContainText("show up by themselves");
  await expectAccessible(page);
  await publishLink(page);
  await expect(heading(page, "Family and friends")).toBeFocused();
  await expect(page.getByText("Ready to send!")).toBeVisible();
  await expect(page.getByText("Copied. Paste it into a message.")).toBeVisible();
  const address = await addressOn(page);
  expect(await page.evaluate(() => (globalThis as unknown as { copied: string }).copied)).toBe(
    address,
  );
  await expectAccessible(page);

  const guest = await openAsGuest(browser, address);
  for (const name of ["Moon", "Mars", "Galaxy"]) await expect(option(guest, name)).toBeVisible();
  await backToLeosList(page);
  await quickAdd(page).fill("A telescope");
  await button(page, "Add").click();
  await expect(page.getByText("Family and friends can see it")).toBeVisible();
  await expect(page.getByText(/^Only you can see this so far/)).toHaveCount(0);
  await returnToTab(guest);
  await expect(heading(guest, "A telescope")).toBeVisible();

  // Only a name tells two links for the same people apart, so this one asks for it.
  await startSharing(page);
  await expect(page.getByLabel("Name of the link")).toHaveValue("Family and friends 2");
  // Leo may not know yet what is going to be on the list.
  await page.getByRole("radio", { name: "Leo" }).check();
  await expect(page.getByLabel("Name of the link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^All 2 ideas/ })).toContainText("stay private");
});

test("a link shows exactly what the organiser previewed", async ({ page, browser }) => {
  await openLeosList(page);
  await startSharing(page);
  // Whatever is missing can't stay behind a closed row.
  await showOptions(page);
  const name = page.getByLabel("Name of the link");
  await name.fill("");
  await page.getByRole("button", { name: /^More options/ }).click();
  await expect(name).toHaveCount(0);
  await publishLink(page);
  await expect(page.getByText("Give the link a name.")).toBeVisible();
  await expect(name).toBeFocused();
  await name.fill("Neighbours");

  await showIdeas(page);
  await expect(page.getByRole("checkbox", { checked: false })).toHaveCount(0);
  await button(page, "Select none").click();
  await publishLink(page);
  await expect(page.getByText("Select at least one idea.")).toBeVisible();
  await expect(box(page, "Moon")).toBeFocused();
  await expectAccessible(page);

  await button(page, "Select all").click();
  await box(page, "Galaxy").uncheck();
  await openPreview(page);
  const preview = page.getByRole("article", { name: "One space puzzle" });
  await expect(preview).toContainText("from €11");
  await expect(preview).toContainText("€15");
  await expect(preview).not.toContainText("Galaxy");
  await expectAccessible(page);

  await publishLink(page);
  await expect(heading(page, "Neighbours")).toBeFocused();
  const address = await addressOn(page);
  const guest = await openAsGuest(browser, address);
  await expect(option(guest, "Moon")).toBeVisible();
  await expect(option(guest, "Mars")).toBeVisible();
  const everything = await guest.content();
  for (const secret of ["Galaxy", "Neighbours"]) expect(everything).not.toContain(secret);

  await backToLeosList(page);
  await expect(page.getByRole("link", { name: "Neighbours" })).toBeVisible();
  await expect(page.getByText("For gift givers · 1 idea").first()).toBeVisible();
  await expectAccessible(page);
});

test("shops can be left out of a link", async ({ page, browser }) => {
  await openLeosList(page);
  await startSharing(page);
  await showIdeas(page);
  await expect(box(page, "example.com")).toBeChecked();
  await box(page, "Moon").uncheck();
  await expect(box(page, "example.com")).toHaveCount(0);
  await box(page, "Moon").check();
  await box(page, "toys.example.org").uncheck();
  await expectAccessible(page);
  await openPreview(page);
  await expect(shop(page, "example.com")).toBeVisible();
  await expect(shop(page, "toys.example.org")).toHaveCount(0);
  await publishLink(page);

  const guest = await openAsGuest(browser, await addressOn(page));
  await expect(shop(guest, "example.com")).toBeVisible();
  expect(await guest.content()).not.toContain("toys.example.org");

  await page.getByRole("link", { name: "Change", exact: true }).click();
  await showIdeas(page);
  await expect(box(page, "example.com")).toBeChecked();
  await expect(box(page, "toys.example.org")).not.toBeChecked();
});

test("a new list can be shared from start to finish", async ({ page, browser }) => {
  await startList(page);
  await button(page, "Sign in to save").click();
  await signIn(page, someone());
  await expect(page.getByText("Only you can see this list.")).toBeVisible();
  await startSharing(page);
  await page.getByRole("radio", { name: "Leo" }).check();
  await openPreview(page);
  await expect(page.getByRole("article", { name: "A football" })).toBeVisible();
  await expect(page.getByText("I’ll get this")).toHaveCount(0);
  await expectAccessible(page);
  await publishLink(page);
  const address = await addressOn(page);

  const leo = await openAddress(browser, address);
  await expect(heading(leo, "Leo turns eight")).toBeVisible();
  await expect(heading(leo, "A football")).toBeVisible();
  await expectNothingToChoose(leo);
  await expectAccessible(leo);
});

test("pressing twice by accident shares only once", async ({ page }) => {
  await openLeosList(page);
  await startSharing(page);
  const press = page.locator("[data-action-bar]").getByRole("button");
  await press.dblclick({ delay: 40 });
  await expect(heading(page, "Family and friends")).toBeVisible();
  await backToLeosList(page);
  await expect(page.getByRole("link", { name: /^Family and friends/ })).toHaveCount(1);
});

test("a link can be copied again", async ({ page }) => {
  await openLeosList(page);
  // Browsers differ in what a test may do with the real clipboard.
  await page.evaluate(() => {
    const clipboard = { writeText: async (text: string) => void (document.title = text) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard });
  });
  const address = await createLink(page, "Neighbours", ["Moon"]);
  await button(page, "Copy link").click();
  const status = page.getByRole("status").last();
  await expect(status).toHaveText("Copied. Paste it into a message.");
  await expect(page).toHaveTitle(address);

  await page.evaluate(() => {
    Object.assign(navigator.clipboard, { writeText: () => Promise.reject(new Error("Denied")) });
  });
  await button(page, "Copy link").click();
  await expect(status).toContainText("you can copy it yourself");
  const selected = await page
    .getByLabel("Address of the link")
    .evaluate((field: HTMLInputElement) =>
      field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0),
    );
  expect(selected).toBe(address);

  await page.reload();
  expect(await addressOn(page)).toBe(address);
});

test("replacing a link locks out whoever has the old one", async ({ page, browser }) => {
  await openLeosList(page);
  const old = await createLink(page, "Neighbours", ["Moon"]);
  const guest = await openAsGuest(browser, old);
  await puzzle(guest).click();
  await expect(reserved(guest)).toBeVisible();

  await button(page, "Make a new address").click();
  await expect(page.getByText("Make a new address for this link?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Yes, make a new one").click();
  await expect(page.getByText("The old address no longer works.")).toBeVisible();
  await expect(page.getByLabel("Address of the link")).not.toHaveValue(old);
  const fresh = await addressOn(page);

  await returnToTab(guest);
  await expect(heading(guest, "This list isn’t available")).toBeVisible();
  await guest.getByRole("link", { name: "My gifts" }).click();
  await expect(guest.getByText("Moon", { exact: true })).toBeVisible();
  const late = await openAddress(browser, old);
  await expect(heading(late, "This list isn’t available")).toBeVisible();
  const other = await openAsGuest(browser, fresh);
  await expect(heading(other, "Already covered")).toBeVisible();
});

test("a link whose address can't be shown again offers a new one right there", async ({
  page,
  browser,
}) => {
  const { links } = await openLeosList(page);
  await page.getByRole("link", { name: "Class parents", exact: true }).click();
  await expect(page.getByText(/we can’t show its address again/)).toBeVisible();
  await expectAccessible(page);
  // Only once on the page, where it is the next thing to do.
  await button(page, "Make a new address").click();
  await expect(page.getByText("Make a new address for this link?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Yes, make a new one").click();
  // The button is gone by then, so the message takes over the focus.
  await expect(page.getByText("The old address no longer works.")).toBeFocused();
  const guest = await openAsGuest(browser, await addressOn(page));
  await expect(heading(guest, "Leo's birthday")).toBeVisible();
  const late = await openAddress(browser, `/g/${links.class.publicId}#${links.class.secret}`);
  await expect(heading(late, "This list isn’t available")).toBeVisible();
  await expect(button(page, "Make a new address")).toBeVisible();
  await expectAccessible(page);
});

test("turning off one link leaves the others open", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  const guest = await openAsGuest(browser, await createLink(page, "Neighbours", ["Moon"]));
  const family = `/g/${links.family.publicId}#${links.family.secret}`;
  const grandma = await openAsGuest(browser, family);
  await puzzle(guest).click();
  await expect(reserved(guest)).toBeVisible();

  await button(page, "Turn off this link").click();
  await button(page, "Yes, turn it off").click();
  await expect(page.getByText("This link is turned off")).toBeVisible();
  await expect(heading(page, "Neighbours")).toBeFocused();
  await expectAccessible(page);
  await returnToTab(guest);
  await expect(heading(guest, "This list isn’t available")).toBeVisible();
  await returnToTab(grandma);
  await expect(grandma.getByText("Someone has this covered.")).toBeVisible();

  await page.getByRole("link", { name: "Back to the list" }).click();
  await expect(page.getByRole("link", { name: "Family", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Neighbours" })).toHaveCount(0);
});

test("what a link shows can be changed", async ({ page, browser }) => {
  await openLeosList(page);
  const guest = await openAsGuest(browser, await createLink(page, "Neighbours", ["Moon"]));
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await showIdeas(page);
  await expect(box(page, "Moon")).toBeChecked();
  await box(page, "Moon").uncheck();
  await box(page, "Galaxy").check();
  await save(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("One space puzzle · Galaxy")).toBeVisible();
  await returnToTab(guest);
  await expect(guest.getByText("Galaxy", { exact: true })).toBeVisible();
  await expect(guest.getByText("Moon", { exact: true })).toHaveCount(0);
  await expect(puzzle(guest)).toBeVisible();
});

test("organisers are warned before they open their own guest link", async ({
  page,
  context,
  browser,
}) => {
  const { links, owner } = await openLeosList(page);
  const own = await context.newPage();
  const received: string[] = [];
  own.on("response", async (response) => {
    if (response.url().includes("/api/guest/")) {
      received.push(await response.text().catch(() => ""));
    }
  });
  const warning = heading(own, "This is your own list");
  // The browser is registered in the background, moments after signing in.
  await expect(async () => {
    received.length = 0;
    await own.goto("about:blank");
    await own.goto(addressOf(links.class));
    await expect(warning).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await expectAccessible(own);
  expect(received.join()).not.toMatch(/puzzle|covered|available/);

  // Leo's own link has nothing to spoil, and other people are not affected.
  const recipient = await context.newPage();
  await recipient.goto(addressOf(links.leo));
  await expect(heading(recipient, "One space puzzle")).toBeVisible();
  await openAsGuest(browser, new URL(addressOf(links.class), page.url()).href);

  await button(own, "Show it anyway").click();
  await expect(option(own, "Mars")).toBeVisible();
  await expect(own).toHaveURL(`/g/${links.class.publicId}`);
  await own.reload();
  await expect(option(own, "Mars")).toBeVisible();

  // Signing out ends it, and the next sign-in asks again.
  await button(page, "Sign out").click();
  await expect(heading(page, "Sign in")).toBeVisible();
  await signIn(page, owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  await expect(async () => {
    await returnToTab(own);
    await expect(warning).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await own.getByRole("link", { name: "Back to my lists" }).click();
  await expect(heading(own, "My lists")).toBeVisible();
});
