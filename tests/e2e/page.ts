import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Locator, type Page } from "@playwright/test";
import { randomSecret } from "../../shared/crypto.ts";
import { seedLeo } from "../backend.ts";
import { leo, type Link, simpleWish } from "../fixtures/leo.ts";

/** Whether the buttons at the end of a form stay at the bottom of the screen, as they normally do. */
const setSticky = (page: Page, isSticky: boolean) =>
  page.evaluate(
    (position) => {
      for (const bar of document.querySelectorAll<HTMLElement>("[data-action-bar]")) {
        bar.style.position = position;
      }
    },
    isSticky ? "" : "static",
  );

/** Half-way from one colour to another, no text has the contrast that it has before and after. */
const endTransitions = (page: Page) =>
  page.evaluate(() => {
    for (const change of document.getAnimations()) {
      // Whatever turns while something loads has no end.
      if (Number.isFinite(change.effect!.getComputedTiming().endTime)) change.finish();
    }
  });

/** Whatever is less than 44 pixels wide or high, although it is there to be pressed. */
const tooSmall = (page: Page) =>
  page.evaluate(() => {
    const pressable = "a[href], button, input, select, textarea";
    return [...document.querySelectorAll<HTMLElement>(pressable)].flatMap((element) => {
      const { labels, type } = element as HTMLInputElement;
      let area: Element = element;
      if (/^(checkbox|radio|file)$/.test(type)) area = labels?.[0] ?? element;
      // Its label is right above it, and a press on that one works as well.
      else if (element.matches(".field label + textarea")) area = element.parentElement!;
      // The link in a row is as large as the whole row.
      else if (getComputedStyle(element, "::after").position === "absolute") {
        area = element.closest(".relative") ?? element;
      }
      const { width, height } = area.getBoundingClientRect();
      // Rounded, because a browser may lay out 43.99 pixels. Without any width, it is not shown.
      const isLarge = width === 0 || Math.round(Math.min(width, height)) >= 44;
      return isLarge ? [] : [`${element.outerHTML.slice(0, 150)}: ${width} × ${height}`];
    });
  });

/** What disappears or sticks out once someone sets text further apart, as WCAG 1.4.12 allows. */
const lostWithSpacing = (page: Page) =>
  page.evaluate(() => {
    const wider = new CSSStyleSheet();
    wider.replaceSync(`
      * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }
      p { margin-bottom: 2em !important }
    `);
    document.adoptedStyleSheets = [wider];
    const root = document.documentElement;
    const lost = root.scrollWidth > root.clientWidth ? ["the page scrolls sideways"] : [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const range = document.createRange();
      range.selectNodeContents(text);
      const { right, bottom, width } = range.getBoundingClientRect();
      // A few texts end with an ellipsis on purpose, because all of it is behind the link.
      if (width === 0 || text.parentElement!.closest(".line-clamp-2, select")) continue;
      for (let around = text.parentElement; around; around = around.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(around);
        const edge = around.getBoundingClientRect();
        // Only for screen readers.
        if (edge.width <= 1) break;
        const isCut =
          (/hidden|clip/.test(overflowX) && right > edge.right + 1) ||
          (/hidden|clip/.test(overflowY) && bottom > edge.bottom + 4);
        if (isCut) lost.push(text.data);
        if (/auto|scroll/.test(overflowX + overflowY)) break;
      }
    }
    document.adoptedStyleSheets = [];
    return lost;
  });

/**
 * No accessibility violations, nothing too small to press and nothing that scrolls sideways, not
 * even with more space between letters and lines.
 */
export async function expectAccessible(page: Page) {
  // Something is always half behind such a bar. People scroll, but the check does not know that.
  await setSticky(page, false);
  await endTransitions(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  await setSticky(page, true);
  expect(violations).toEqual([]);
  expect(await tooSmall(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(await lostWithSpacing(page)).toEqual([]);
}

/** Whether the file arrived, and not only the place for it. */
export async function expectLoaded(image: Locator) {
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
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
export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Long enough for the key to repeat. */
export async function holdEnter(target: Locator) {
  await target.focus();
  const { keyboard } = target.page();
  for (let i = 0; i < 3; i++) await keyboard.down("Enter");
  await keyboard.up("Enter");
}

/** A guest page has nothing to press, except for the button that is always there. */
export const expectNothingToChoose = (page: Page) =>
  expect(page.getByRole("button")).toHaveText(["Report a problem"]);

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
  await page.getByLabel("First ideas").fill("LEGO fire station\n\n  A football ");
}

/** Leo's list, opened by its organiser. It may have more ideas after the puzzle. */
export async function openLeosList(page: Page, more: string[] = []) {
  const seeded = await seedLeo({ wishes: [...leo.wishes, ...more.map(simpleWish)] });
  await page.goto(`/lists/${seeded.listId}`);
  await signIn(page, seeded.owner);
  await expect(heading(page, "Leo's birthday")).toBeVisible();
  return seeded;
}

/** The ideas on the page of a list, as its organiser sees them. */
export const ideaRows = (page: Page) =>
  page.getByRole("list", { name: "Ideas", exact: true }).getByRole("listitem");
export const ideaRow = (page: Page, title: string) =>
  ideaRows(page).filter({ has: page.getByRole("link", { name: title, exact: true }) });

/** Goes from the list to the page of one idea. */
export async function openIdea(page: Page, title: string) {
  await ideaRow(page, title).getByRole("link").click();
  await expect(heading(page, "Change anything you like")).toBeVisible();
}

/** Where ideas are typed or pasted on the page of a list. */
export const quickAdd = (page: Page) => page.getByLabel("Type an idea or paste a link");

const KIND = "What kind of idea is it?";
/** Changes what type of idea the form is about. */
export async function pickKind(page: Page, kind: string) {
  await page.getByRole("button", { name: KIND }).click();
  const kinds = page.getByRole("list", { name: KIND });
  await kinds.getByRole("button", { name: new RegExp(`^${kind}`) }).click();
}

/** The switch in the form of an idea that decides whether a link shows it. */
export const shownTo = (page: Page, link: string) =>
  page.getByRole("switch", { name: `Show to ${link}` });

/** Goes from the list to a new idea of a certain type. */
export async function startIdea(page: Page, title: string, kind: string) {
  await page.getByRole("link", { name: "Add with details" }).click();
  await page.getByLabel("What is it?").fill(title);
  await pickKind(page, kind);
}

/** The address on the page of a link, once it has loaded. */
export async function addressOn(page: Page) {
  const field = page.getByLabel("Address of the link");
  await expect(field).toHaveValue(/\/g\/.+#.{43}$/);
  return field.inputValue();
}

/** With enough room, the preview of a link is beside the choices. On a phone it is behind a row. */
export const isWide = (page: Page) => page.viewportSize()!.width >= 1024;

/** Opens a row that says what was decided, unless it is open already. */
export async function unfold(page: Page, name: string | RegExp) {
  const row = page.getByRole("button", { name }).and(page.locator("[aria-expanded]"));
  await expect(row).toBeVisible();
  if ((await row.getAttribute("aria-expanded")) === "false") await row.click();
}
/** On the page of a link, the row that says how many ideas it shows. */
export const showIdeas = (page: Page) => unfold(page, /^(All )?\d+ (of \d+ )?ideas?/);
export const showOptions = (page: Page) => unfold(page, /^More options/);

/** Goes from the list to the page that shares it. */
export const startSharing = (page: Page) =>
  page.getByRole("link", { name: /^Share (this list|with others)$/ }).click();

export async function openPreview(page: Page) {
  if (!isWide(page)) await unfold(page, "What they will see");
  await expect(page.getByText("What they will see")).toBeVisible();
}
/** One press creates the link, and copies it or opens the menu of the phone. */
export const publishLink = (page: Page) =>
  page.locator("[data-action-bar]").getByRole("button", { name: /^(Copy link|Share)$/ }).click();
/** Saves changes to a link that already exists, or to an idea. */
export const save = (page: Page) => button(page, "Save").click();

/** From the page of a link or an idea to Leo's list, which they belong to. */
export async function backToLeosList(page: Page) {
  await page.getByRole("link", { name: "Leo's birthday", exact: true }).click();
  await expect(heading(page, "Leo's birthday")).toBeVisible();
}

/** Creates a link to some options of the puzzle on Leo's list, and returns its address. */
export async function createLink(page: Page, name: string, options: string[]) {
  await startSharing(page);
  await showIdeas(page);
  await button(page, "Select none").click();
  for (const label of options) await page.getByRole("checkbox", { name: label }).check();
  await showOptions(page);
  await page.getByLabel("Name of the link").fill(name);
  await publishLink(page);
  await expect(heading(page, name)).toBeVisible();
  return addressOn(page);
}
