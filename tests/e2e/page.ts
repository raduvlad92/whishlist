import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page } from "@playwright/test";
import { randomSecret } from "../../shared/crypto.ts";
import { seedLeo } from "../backend.ts";
import type { Link } from "../fixtures/leo.ts";

/** No accessibility violations, and nothing that scrolls sideways. */
export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

/** Coming back to the tab makes a guest page check for changes. */
export const returnToTab = (page: Page) => page.evaluate(() => dispatchEvent(new Event("focus")));

export const addressOf = ({ publicId, secret }: Link) => `/g/${publicId}#${secret}`;

/** Opens an address in a separate browser. */
export async function openAddress(browser: Browser, address: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(address);
  return page;
}

export const someone = () => `maria-${randomSecret().slice(0, 8)}`;
export const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

export async function signIn(page: Page, name: string) {
  await page.getByLabel("Local sign-in: any name").fill(name);
  await button(page, "Sign in").click();
}

export async function startList(page: Page) {
  await page.goto("/");
  await page.getByLabel("Who is it for?").fill("Leo");
  await page.getByLabel("Name of the list").fill("Leo turns eight");
  await page.getByLabel("First ideas (optional)").fill("LEGO fire station\n\n  A football ");
}

/** Leo's list, opened by its organiser. */
export async function openLeosList(page: Page) {
  const seeded = await seedLeo();
  await page.goto(`/lists/${seeded.listId}`);
  await signIn(page, seeded.owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  return seeded;
}
