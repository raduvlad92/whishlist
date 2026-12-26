import { expect, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { withSeenPrices } from "../fixtures/leo.ts";
import { addressOf, expectAccessible, heading, openAddress } from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("guests see on which day a shop showed its price", async ({ browser }) => {
  const { links } = await seedLeo(withSeenPrices);
  const page = await openAddress(browser, addressOf(links.class));
  await expect(heading(page, "Leo's birthday")).toBeVisible();

  const socks = page.getByRole("article").filter({ hasText: "Warm socks" });
  await expect(socks).toContainText("€13");
  await expect(socks.getByText("Seen on Dec 20, 2026", { exact: true })).toBeVisible();

  // Two shops sell this one, so each price has its own day.
  const puzzle = page.getByRole("article").filter({ hasText: "One space puzzle" });
  const at = (host: string) =>
    puzzle
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: host }) })
      .last();
  await expect(at("example.com")).toContainText("€12Seen on Dec 20, 2026");
  await expect(at("toys.example.org")).toContainText("€11Seen on Dec 24, 2026");
  await expect(puzzle.getByRole("listitem").filter({ hasText: "Mars" })).not.toContainText("Seen");
  await expect(
    page.getByText("Prices without a date were entered by the organiser. Shops may differ."),
  ).toBeVisible();
  await expectAccessible(page);

  await socks.getByRole("button", { name: /^I’ll get this/ }).click();
  const gift = page.getByRole("article").filter({ hasText: "Warm socks" });
  await expect(gift.getByRole("link", { name: /^Go to example\.org/ })).toBeVisible();
  await expect(gift.getByText("Seen on Dec 20, 2026")).toBeVisible();
  await expectAccessible(page);
});
