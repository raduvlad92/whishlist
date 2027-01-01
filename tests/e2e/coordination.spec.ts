import { expect, type Page, test } from "@playwright/test";
import { internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import { callService, guestWishes, openLink, runMutation, seedLeo } from "../backend.ts";
import { type Link, withTelescope } from "../fixtures/leo.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  openAddress,
  returnToTab,
  signIn,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const DAY = 24 * 60 * 60 * 1000;
const PUZZLE = "One space puzzle";
const FUND = "A telescope fund";
const card = (page: Page, name: string) => page.getByRole("article", { name });
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const freePuzzle = (page: Page) => button(page, `Make it available again: ${PUZZLE}`);

async function openList(page: Page, { listId, owner }: { listId: string; owner: string }) {
  await page.goto(`/lists/${listId}`);
  await signIn(page, owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
}

/** Goes from the list to what was chosen, and agrees to see it. */
async function reveal(page: Page) {
  await page.getByRole("link", { name: "See what was chosen" }).click();
  await button(page, "Show it").press("Enter");
}

/** Chooses or pledges as another guest would, but without a browser. */
async function takeElsewhere(link: Link) {
  const guest = await openLink(link);
  const wishOf = (title: string) => guestWishes(guest.list).find((wish) => wish.title === title)!;
  return {
    ...guest,
    reserveMars: async () => {
      const { id, options, view } = wishOf(PUZZLE);
      const mars = options.find(({ label }) => label === "Mars")!;
      return (await guest.reserve(id, mars.id, view)).body.receipt!;
    },
    chipIn: async (euros: number) => {
      const { id, view } = wishOf(FUND);
      return (await guest.pledge(id, euros * 100, view)).body.receipt!;
    },
  };
}

test("an organiser agrees to see what was chosen and cancels a reservation", async ({
  browser,
  page,
}) => {
  const seeded = await seedLeo(withTelescope);
  const maria = await openAddress(browser, addressOf(seeded.links.class));
  await button(maria, "I’ll get this: Mars").click();
  await expect(card(maria, PUZZLE)).toContainText("Reserved for you");

  const received: string[] = [];
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => received.push(String(payload))),
  );
  await openList(page, seeded);
  await page.getByRole("link", { name: "See what was chosen" }).click();
  await expect(heading(page, "Show what was chosen?")).toBeVisible();
  await expectAccessible(page);
  // Before the answer, nothing about it even reaches the browser.
  expect(received.join()).toContain("Leo's birthday");
  expect(received.join()).not.toMatch(/isLate|reserved/);
  await page.getByRole("link", { name: "Keep the surprise" }).click();
  await expect(heading(page, "Leo's birthday")).toBeFocused();

  await reveal(page);
  await expect(page.getByText("1 of 2 still available")).toBeVisible();
  await expect(page.locator(":focus")).toContainText("1 of 2 still available");
  await expect(section(page, "Chosen")).toContainText("Mars · Reserved");
  await expect(section(page, "Still available")).toContainText(FUND);
  await expect(section(page, "Worth asking about")).toBeHidden();
  await expectAccessible(page);

  await freePuzzle(page).press("Enter");
  await expect(page.getByText("Let someone else choose this?")).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(freePuzzle(page)).toBeFocused();
  await freePuzzle(page).press("Enter");
  await button(page, "Yes, make it available").press("Enter");
  await expect(page.locator(":focus")).toContainText(`“${PUZZLE}” can be chosen again.`);
  await expect(page.getByText("2 of 2 still available")).toBeVisible();
  await expect(section(page, "Chosen")).toBeHidden();

  // Maria still has the old page open and has just been to the shop.
  await button(maria, "I bought it").click();
  await expect(card(maria, PUZZLE)).toContainText("Reservation cancelled");
  await expect(card(maria, PUZZLE)).toContainText("Talk to them before you buy");
  await expect(maria.getByText("1 of 1 still available")).toBeVisible();
  await expectAccessible(maria);
  await maria.getByRole("link", { name: "My gifts" }).click();
  await expect(card(maria, PUZZLE)).toContainText("Reservation cancelled");
  await expectAccessible(maria);
  await button(maria, "Got it").press("Enter");
  await expect(maria.getByText("This is no longer reserved for you.").first()).toBeVisible();
  await maria.goBack();
  await expect(button(maria, "I’ll get this: Mars")).toBeVisible();

  // Each visit asks again.
  await page.reload();
  await expect(heading(page, "Show what was chosen?")).toBeVisible();
  await expect(page.getByText("still available")).toBeHidden();
});

test("an organiser cancels one of two pledges", async ({ browser, page }) => {
  const seeded = await seedLeo(withTelescope);
  const maria = await openAddress(browser, addressOf(seeded.links.family));
  await button(maria, `I’ll chip in: ${FUND}`).click();
  await maria.getByLabel("Your part in EUR").fill("70");
  await button(maria, "Pledge").click();
  await expect(card(maria, FUND)).toContainText("You pledged €70");
  await (await takeElsewhere(seeded.links.family)).chipIn(50);

  await openList(page, seeded);
  await reveal(page);
  await expect(page.getByText("1 of 2 still available")).toBeVisible();
  const chosen = section(page, "Chosen");
  await expect(chosen).toContainText("Fully pledged");
  await expect(chosen).toContainText("€50");
  await expectAccessible(page);
  await button(page, `Cancel pledge: ${FUND}, €70`).press("Enter");
  await expect(page.getByText("Cancel the pledge of €70?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Yes, cancel it").press("Enter");
  await expect(page.locator(":focus")).toContainText("The pledge of €70 was cancelled.");
  await expect(chosen).toContainText("€70 still missing");
  await expect(button(page, `Cancel pledge: ${FUND}, €50`)).toBeVisible();

  await returnToTab(maria);
  await expect(card(maria, FUND)).toContainText("Pledge of €70 cancelled");
  await expectAccessible(maria);
  await button(maria, "Got it").press("Enter");
  await expect(maria.getByRole("status")).toHaveText("Your pledge no longer counts.");
  await expect(card(maria, FUND)).toContainText("€70 still missing");
  await expect(button(maria, `I’ll chip in: ${FUND}`)).toBeVisible();
});

test("a forgotten reservation comes first, and a gift that was bought stays", async ({ page }) => {
  // Nobody can wait a week for this, so here every reservation on the page is an old one.
  await page.routeWebSocket(/\/sync/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) =>
      socket.send(String(message).replaceAll('"isLate":false', '"isLate":true')),
    );
  });
  const seeded = await seedLeo(withTelescope);
  const guest = await takeElsewhere(seeded.links.class);
  const receipt = await guest.reserveMars();
  await openList(page, seeded);
  await reveal(page);
  await expect(section(page, "Worth asking about")).toContainText("Mars · Reserved");
  await expect(section(page, "Chosen")).toBeHidden();
  await expectAccessible(page);

  await guest.change(receipt, "confirm");
  await expect(page.getByText("Mars · Bought")).toBeVisible();
  await expect(freePuzzle(page)).toBeHidden();
});

test("a gift that is bought at the last moment is not cancelled", async ({ page }) => {
  // Holds back what the server says, as a slow connection would.
  let isSlow = false;
  await page.routeWebSocket(/\/sync/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      if (isSlow && !String(message).includes("MutationResponse")) return;
      socket.send(message);
    });
  });
  const seeded = await seedLeo();
  const guest = await takeElsewhere(seeded.links.class);
  const receipt = await guest.reserveMars();
  await openList(page, seeded);
  await reveal(page);
  await freePuzzle(page).press("Enter");
  isSlow = true;
  await guest.change(receipt, "confirm");
  await button(page, "Yes, make it available").press("Enter");
  await expect(page.locator(":focus")).toContainText("This was changed somewhere else.");
  await expectAccessible(page);
});

test("a guest leaves a name, changes it and takes it back", async ({ browser, page }) => {
  const seeded = await seedLeo(withTelescope);
  const maria = await openAddress(browser, addressOf(seeded.links.family));
  const name = maria.getByLabel("Your name");
  await button(maria, "I’ll get this: Mars").click();
  await button(maria, "Leave your name").press("Enter");
  await expect(name).toBeFocused();
  await expect(card(maria, PUZZLE)).toContainText("Other guests never do.");
  await expectAccessible(maria);
  // Going back leads to where it started, and so does saving nothing.
  await name.press("Escape");
  await expect(button(maria, "Leave your name")).toBeFocused();
  await button(maria, "Leave your name").press("Enter");
  await name.press("Enter");
  await expect(button(maria, "Leave your name")).toBeFocused();

  await button(maria, "Leave your name").press("Enter");
  await name.fill("  Maria ");
  await maria.route("**/name", (route) => route.abort());
  await name.press("Enter");
  await expect(maria.getByRole("alert")).toContainText("We couldn’t save that.");
  await expectAccessible(maria);
  await maria.unroute("**/name");
  await name.press("Enter");
  await expect(card(maria, PUZZLE)).toContainText("You left the name “Maria”.");
  await expect(button(maria, "Change my name")).toBeFocused();
  await expectAccessible(maria);
  // It does not get in the way of anything else on the card.
  await button(maria, "I bought it").click();
  await expect(card(maria, PUZZLE)).toContainText("You bought this");
  await button(maria, "I haven’t bought it after all").click();

  const grandma = await openAddress(browser, addressOf(seeded.links.family));
  await expect(card(grandma, PUZZLE)).toBeVisible();
  expect(await grandma.content()).not.toContain("Maria");

  await openList(page, seeded);
  await reveal(page);
  await expect(section(page, "Chosen")).toContainText("From Maria");
  await expectAccessible(page);
  await freePuzzle(page).press("Enter");
  await expect(page.getByText("Ask Maria first: it may be bought already.")).toBeVisible();

  await button(maria, "Change my name").press("Enter");
  await expect(name).toHaveValue("Maria");
  await button(maria, "Remove my name").press("Enter");
  await expect(button(maria, "Leave your name")).toBeFocused();
  await expect(section(page, "Chosen")).not.toContainText("From Maria");
  await expect(page.getByText("Ask around first")).toBeVisible();

  await button(maria, `I’ll chip in: ${FUND}`).click();
  await maria.getByLabel("Your part in EUR").fill("70");
  await button(maria, "Pledge").click();
  await card(maria, FUND).getByRole("button", { name: "Leave your name" }).click();
  await name.fill("Maria and Tom");
  await name.press("Enter");
  await expect(section(page, "Chosen")).toContainText("€70 From Maria and Tom");
});

test("the names go a month after the list was closed", async ({ page }) => {
  const seeded = await seedLeo(withTelescope);
  const { listId, links } = seeded;
  const maria = await takeElsewhere(links.family);
  const { id: receiptId } = await maria.reserveMars();
  const { sessionDigest } = maria;
  await callService(servicePaths.name, { sessionDigest, receiptId, name: "Maria" });
  const closedAt = Date.now() - 29 * DAY;
  await runMutation(internal.testing.setClosed, { listId, closedAt });

  await openList(page, seeded);
  await reveal(page);
  await expect(section(page, "Chosen")).toContainText("From Maria");
  await expect(page.getByText(/^We delete your guests’ names after .* 20\d\d\./)).toBeVisible();
  await expectAccessible(page);

  // Two days later, and the night after that.
  await runMutation(internal.testing.setClosed, { listId, closedAt: closedAt - 2 * DAY });
  const { sweep } = internal.jobs.retention;
  await runMutation(sweep, { task: "closedLists", now: Date.now(), cursor: null });
  await expect(page.getByText("If guests left you their names, we deleted those")).toBeVisible();
  await expect(section(page, "Chosen")).toContainText("Mars · Reserved");
  await expect(section(page, "Chosen")).not.toContainText("Maria");
  await expectAccessible(page);
});
