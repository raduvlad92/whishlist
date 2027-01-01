import { expect, type Page, test } from "@playwright/test";
import { LIMITS, type Refusal } from "../../shared/wishes.ts";
import { seedLeo } from "../backend.ts";
import { leo } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  openAddress,
  signIn,
  someone,
  startList,
} from "./page.ts";

/**
 * What people see while something is switched off. All tests share one backend, so nothing is really
 * switched off here: only its answers are what they would be then.
 */

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

/** Answers guests like a paused app, until the returned function is called. */
async function pauseGuests(page: Page) {
  const api = "**/api/**";
  const json = { error: { code: "paused", requestId: "none" } };
  await page.route(api, (route) => route.fulfill({ status: 503, json }));
  return () => page.unroute(api);
}

/** Refuses to let an organiser in, until the returned function is called. */
async function refuseOrganisers(page: Page, code: Refusal) {
  let isRefusing = true;
  await page.routeWebSocket(/\/sync/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const { type, udfPath, requestId } = JSON.parse(String(message)) as Record<string, string>;
      const isEntry = type === "Mutation" && udfPath === "owner/account:ensure";
      if (!isEntry || !isRefusing) return server.send(message);
      const refusal = { success: false, result: "Refused", errorData: { code }, logLines: [] };
      socket.send(JSON.stringify({ type: "MutationResponse", requestId, ...refusal }));
    });
  });
  return () => void (isRefusing = false);
}

test("a link still works after everything was switched off", async ({ browser }) => {
  const { links } = await seedLeo();
  const page = await (await browser.newContext()).newPage();
  const resume = await pauseGuests(page);
  const address = addressOf(links.class);
  await page.goto(address);
  await expect(heading(page, "Back soon")).toBeVisible();
  await expectAccessible(page);
  // Whoever gives up now can use the same address later.
  expect(page.url()).toContain(address);
  await button(page, "Try again").click();
  await expect(heading(page, "Back soon")).toBeVisible();
  await resume();
  await button(page, "Try again").click();
  await expect(heading(page, "Leo's birthday")).toBeVisible();
});

test("a guest in the middle of choosing learns that it did not work", async ({ browser }) => {
  const { links } = await seedLeo();
  const page = await openAddress(browser, addressOf(links.class));
  const choose = button(page, "I’ll get this: Mars");
  await expect(choose).toBeVisible();
  const resume = await pauseGuests(page);
  await choose.click();
  await expect(heading(page, "Back soon")).toBeVisible();
  await page.goto("/my-gifts");
  await expect(heading(page, "Back soon")).toBeVisible();
  await expectAccessible(page);
  await resume();
  await button(page, "Try again").click();
  await expect(heading(page, "No gifts in this browser")).toBeVisible();
});

test("a private link is not used up while everything is switched off", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await pauseGuests(page);
  const secret = "s".repeat(43);
  await page.goto(`/my-gifts#${secret}`);
  await button(page, "Open my gift").click();
  await expect(page.getByText("We’re working on the app right now.").last()).toBeVisible();
  await expect(button(page, "Open my gift")).toBeEnabled();
  expect(page.url()).toContain(secret);
  await expectAccessible(page);
});

test("an organiser can go on where they were once everything works again", async ({ page }) => {
  const { owner, listId } = await seedLeo();
  const resume = await refuseOrganisers(page, "paused");
  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await expect(heading(page, "Back soon")).toBeVisible();
  await expectAccessible(page);
  resume();
  await button(page, "Try again").click();
  await expect(heading(page, "Leo's birthday")).toBeVisible();
});

test("someone new finds no room, and their list waits for them", async ({ page }) => {
  const resume = await refuseOrganisers(page, "full");
  await startList(page);
  await button(page, "Sign in to save").click();
  await signIn(page, someone());
  await expect(heading(page, "No room for new people yet")).toBeFocused();
  await expectAccessible(page);
  resume();
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(heading(page, "Leo turns eight")).toBeVisible();
  await expect(heading(page, "A football")).toBeVisible();
});

test("someone who does not want to wait leaves nothing behind", async ({ page }) => {
  await refuseOrganisers(page, "full");
  await page.goto("/sign-in");
  await signIn(page, someone());
  await button(page, "Delete my email address").press("Enter");
  await expect(heading(page, "Your email address is deleted")).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Back to the start page" }).click();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
});

test("a list says when there is only room for a few more links", async ({ page }) => {
  const linksOf = (count: number) => {
    const more = Array.from({ length: count - 1 }, (_, index) => [
      `more${index}`,
      { ...leo.shares.family, label: `Neighbour ${index}` },
    ]);
    return { class: leo.shares.class, ...Object.fromEntries(more) } as typeof leo.shares;
  };
  const almost = await seedLeo({ shares: linksOf(LIMITS.linksPerList - 1) });
  await page.goto(`/lists/${almost.listId}`);
  await signIn(page, almost.owner);
  await expect(page.getByText("You can add 1 more.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Share with others" })).toBeVisible();
  await expectAccessible(page);

  await button(page, "Sign out").click();
  const full = await seedLeo({ shares: linksOf(LIMITS.linksPerList) });
  await page.goto(`/lists/${full.listId}`);
  await signIn(page, full.owner);
  await expect(
    page.getByText("A list can’t have more than 10 links. Turn one off to create another."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Share with others" })).toBeHidden();
  await expectAccessible(page);
});
