import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Locator, type Page } from "@playwright/test";
import { randomSecret } from "../../shared/crypto.ts";
import { seedLeo } from "../backend.ts";
import { leo, type Link, simpleWish } from "../fixtures/leo.ts";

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

/** Long enough for the key to repeat. */
export async function holdEnter(target: Locator) {
  await target.focus();
  const { keyboard } = target.page();
  for (let i = 0; i < 3; i++) await keyboard.down("Enter");
  await keyboard.up("Enter");
}

export const shop = (within: Page | Locator, host: string) =>
  within.getByRole("link", { name: `View shop · ${host} (opens in a new tab)` });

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

/** Leo's list, opened by its organiser. It may have more ideas after the puzzle. */
export async function openLeosList(page: Page, more: string[] = []) {
  const seeded = await seedLeo({ wishes: [...leo.wishes, ...more.map(simpleWish)] });
  await page.goto(`/lists/${seeded.listId}`);
  await signIn(page, seeded.owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  return seeded;
}

/** The address on the page of a link, once it has loaded. */
export async function addressOn(page: Page) {
  const field = page.getByLabel("Link", { exact: true });
  await expect(field).toHaveValue(/\/g\/.+#.{43}$/);
  return field.inputValue();
}

/** Creates a link to some options of the puzzle on Leo's list, and returns its address. */
export async function createLink(page: Page, name: string, options: string[]) {
  await page.getByRole("link", { name: "Create a link" }).click();
  await page.getByLabel("Name of the link").fill(name);
  for (const label of options) await page.getByRole("checkbox", { name: label }).check();
  await button(page, "Preview").click();
  await button(page, "Create a link").click();
  await expect(heading(page, name)).toBeVisible();
  return addressOn(page);
}
