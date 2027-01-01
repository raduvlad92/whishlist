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
  isWide,
  openAddress,
  openLeosList,
  openPreview,
  returnToTab,
  saveLink,
  shop,
  signIn,
  someone,
  startList,
  submitChoices,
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

test("a link shows exactly what the organiser previewed", async ({ page, browser }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Create a link" }).click();
  await expect(heading(page, "Create a link")).toBeFocused();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  // It already has a name, until the organiser thinks of a better one.
  const name = page.getByLabel("Name of the link");
  await expect(name).toHaveValue("Family and friends");
  await submitChoices(page);
  await expect(page.getByText("Select at least one idea.")).toBeVisible();
  await expect(box(page, "Moon")).toBeFocused();
  await expectAccessible(page);

  await name.fill("");
  await button(page, "Select all").click();
  await box(page, "Galaxy").uncheck();
  await submitChoices(page);
  await expect(page.getByText("Give the link a name.")).toBeVisible();
  await expect(name).toBeFocused();
  await name.fill("Neighbours");
  await openPreview(page);
  const preview = page.getByRole("article", { name: "One space puzzle" });
  await expect(preview).toContainText("from €11");
  await expect(preview).toContainText("€15");
  await expect(preview).not.toContainText("Galaxy");
  await expectAccessible(page);

  if (!isWide(page)) {
    await expect(heading(page, "This is what they will see")).toBeFocused();
    await expect(page.getByText("The link doesn’t exist yet.")).toBeVisible();
    // Going back keeps what was chosen.
    await button(page, "Back").click();
    await expect(heading(page, "Create a link")).toBeFocused();
    await expect(box(page, "Moon")).toBeChecked();
    await expect(box(page, "Galaxy")).not.toBeChecked();
    await button(page, "Preview").click();
  }
  await button(page, "Create a link").click();
  await expect(heading(page, "Neighbours")).toBeFocused();
  await expect(page.getByText("Your link is ready. Now send it to them.")).toBeVisible();
  const address = await addressOn(page);
  await expectAccessible(page);

  const guest = await openAsGuest(browser, address);
  await expect(option(guest, "Moon")).toBeVisible();
  await expect(option(guest, "Mars")).toBeVisible();
  const everything = await guest.content();
  for (const secret of ["Galaxy", "Neighbours"]) expect(everything).not.toContain(secret);

  await backToLeosList(page);
  await expect(page.getByRole("link", { name: "Neighbours" })).toBeVisible();
  await expect(page.getByText("For gift givers · shows 1 of 1").first()).toBeVisible();
  await expectAccessible(page);
});

test("shops can be left out of a link", async ({ page, browser }) => {
  await openLeosList(page);
  await page.getByRole("link", { name: "Create a link" }).click();
  await page.getByLabel("Name of the link").fill("Neighbours");
  await expect(box(page, "example.com")).toHaveCount(0);
  await box(page, "Moon").check();
  await expect(box(page, "example.com")).toBeChecked();
  await expectAccessible(page);
  await box(page, "toys.example.org").uncheck();
  await openPreview(page);
  await expect(shop(page, "example.com")).toBeVisible();
  await expect(shop(page, "toys.example.org")).toHaveCount(0);
  await expectAccessible(page);
  await button(page, "Create a link").click();

  const guest = await openAsGuest(browser, await addressOn(page));
  await expect(shop(guest, "example.com")).toBeVisible();
  expect(await guest.content()).not.toContain("toys.example.org");

  await page.getByRole("link", { name: "Change what it shows" }).click();
  await expect(box(page, "example.com")).toBeChecked();
  await expect(box(page, "toys.example.org")).not.toBeChecked();
});

test("a new list can be shared from start to finish", async ({ page, browser }) => {
  await startList(page);
  await button(page, "Sign in to save").click();
  await signIn(page, someone());
  await expect(page.getByText("Nobody else can see this list yet.")).toBeVisible();
  await page.getByRole("link", { name: "Create a link" }).click();
  await page.getByLabel("Name of the link").fill("Leo’s own");
  await page.getByRole("radio", { name: /^Leo/ }).check();
  await button(page, "Select all").click();
  await openPreview(page);
  await expect(page.getByRole("article", { name: "A football" })).toBeVisible();
  await expect(page.getByText("I’ll get this")).toHaveCount(0);
  await expectAccessible(page);
  await button(page, "Create a link").click();
  const address = await addressOn(page);

  const leo = await openAddress(browser, address);
  await expect(heading(leo, "Leo turns eight")).toBeVisible();
  await expect(heading(leo, "A football")).toBeVisible();
  await expectNothingToChoose(leo);
  await expectAccessible(leo);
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
  await page.getByRole("link", { name: "Change what it shows" }).click();
  await expect(box(page, "Moon")).toBeChecked();
  await box(page, "Moon").uncheck();
  await box(page, "Galaxy").check();
  await saveLink(page);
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
