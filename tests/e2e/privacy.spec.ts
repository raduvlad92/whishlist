import { expect, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { addressOf, expectAccessible, heading } from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

test("guests find out what happens to their data, in their language", async ({ page }) => {
  const { links } = await seedLeo();
  await page.goto(addressOf(links.class));
  await page.getByRole("combobox", { name: "Language" }).selectOption("Deutsch");
  await page.getByRole("link", { name: "Datenschutz und Kontakt" }).click();
  await expect(heading(page, "Datenschutz und Kontakt")).toBeVisible();
  await expect(page).toHaveTitle("Datenschutz und Kontakt");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByText("Alex Example")).toBeVisible();
  await expect(page.getByText("12345 Example Town")).toBeVisible();
  const address = page.getByRole("link", { name: "hello@wishlist.test" });
  await expect(address).toHaveAttribute("href", "mailto:hello@wishlist.test");
  await expect(page.getByText("Stand: 26. Dezember 2026.")).toBeVisible();

  // The list is still open afterwards.
  await page.getByRole("link", { name: "Zurück" }).click();
  await expect(page.getByRole("article", { name: "One space puzzle" })).toBeVisible();
});

test("organisers find it before they sign in", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Privacy and contact" }).click();
  await expect(heading(page, "If you make lists")).toBeVisible();
});

for (const locale of ["en-GB", "de-DE", "it-IT", "ro-RO"]) {
  test(`everyone can read it in ${locale}`, async ({ browser }) => {
    const page = await (await browser.newContext({ locale })).newPage();
    // It loads nothing from anybody else, and asks nobody anything.
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() !== "document") asked.push(new URL(request.url()).pathname);
    });
    const response = await page.goto("/privacy");
    const policy = response!.headers()["content-security-policy"];
    expect(policy).toMatch(
      /^default-src 'none'; script-src 'self' 'sha256-\S+'; .*connect-src 'self';/,
    );
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", locale.slice(0, 2));
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(8);
    await expectAccessible(page);
    expect(asked.filter((path) => !/^\/(assets\/|icon|apple)/.test(path))).toEqual([]);
  });
}
