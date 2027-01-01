import { expect, type Locator, type Page, test } from "@playwright/test";
import { seedLeo } from "../backend.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { addressOf, addressOn, button, heading, openAddress, someone } from "./page.ts";

test.skip(({ browserName }) => browserName === "webkit", "Safari leaves out links by default");

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

/** Whether people can tell where they are: a ring around it, and nothing in front of it. */
const focusOn = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement as HTMLInputElement | null;
    if (!element || element === document.body) return null;
    const label = /^(checkbox|radio|file)$/.test(element.type) ? element.labels?.[0] : undefined;
    // Some have it around their label or the box they are in.
    const rings = [element, label, element.closest(".field")].flatMap((around) =>
      around ? [getComputedStyle(around).outlineStyle] : [],
    );
    const { left, top, width, height } = (label ?? element).getBoundingClientRect();
    const inFront = document.elementFromPoint(left + width / 2, top + height / 2);
    // The label of an empty field lies on it, and takes a moment to make room.
    const isOwnLabel = [...(element.labels ?? [])].some((one) => one.contains(inFront));
    return {
      name: element.ariaLabel ?? (label ?? element).textContent,
      hasRing: rings.some((style) => style !== "none"),
      isSeen: !!inFront && (isOwnLabel || element.contains(inFront) || inFront.contains(element)),
    };
  });

/** Goes on with the Tab key until it gets there, and looks at every stop on the way. */
async function tabTo(target: Locator, key: "Tab" | "Shift+Tab" = "Tab") {
  const page = target.page();
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(key);
    const focus = await focusOn(page);
    // Behind the last one, the focus leaves the page.
    if (focus) expect(focus).toMatchObject({ hasRing: true, isSeen: true });
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("The Tab key never gets there.");
}

async function press(target: Locator, key = "Enter") {
  await tabTo(target);
  await target.page().keyboard.press(key);
}

/** The same for something further up. */
async function pressBefore(target: Locator) {
  await tabTo(target, "Shift+Tab");
  await target.page().keyboard.press("Enter");
}

async function type(target: Locator, text: string) {
  await tabTo(target);
  await target.page().keyboard.type(text);
}

/** Without it, the next Tab would start at the top of the page again. */
const expectFocusKept = (page: Page) => expect.poll(() => focusOn(page)).not.toBeNull();

test("a guest needs nothing but a keyboard", async ({ browser }) => {
  const { links } = await seedLeo(withTelescope);
  const page = await openAddress(browser, addressOf(links.family));

  await press(button(page, "I’ll get this: Moon"));
  await expect(heading(page, "One space puzzle")).toBeFocused();
  await press(button(page, "I bought it"));
  await expect(page.getByText("You bought this", { exact: true })).toBeVisible();
  await expectFocusKept(page);
  await press(button(page, "I haven’t bought it after all"));
  await expect(page.getByText("Reserved for you", { exact: true })).toBeVisible();
  await press(button(page, "Leave your name"));
  await expectFocusKept(page);
  await page.keyboard.press("Escape");
  await expect(button(page, "Leave your name")).toBeFocused();
  await press(button(page, "I changed my mind"));
  await expectFocusKept(page);
  await press(button(page, "Yes, let it go"));
  await expect(heading(page, "One space puzzle")).toBeFocused();

  await press(button(page, "I’ll chip in: A telescope fund"));
  await expect(page.getByLabel("Your part in EUR")).toBeFocused();
  await page.keyboard.type("30");
  await page.keyboard.press("Enter");
  await expect(heading(page, "A telescope fund")).toBeFocused();
  await pressBefore(page.getByRole("link", { name: "My gifts" }));
  await expect(heading(page, "My gifts")).toBeVisible();
  await press(page.getByRole("link", { name: "Back to the list" }));
  await expect(heading(page, "A telescope fund")).toBeVisible();
});

test("an organiser needs nothing but a keyboard", async ({ page }) => {
  await page.goto("/");
  await type(page.getByLabel("Who is it for?"), "Leo");
  await type(page.getByLabel("Name of the list"), "Leo turns eight");
  await page.keyboard.press("Enter");
  await expect(heading(page, "Sign in")).toBeFocused();
  await type(page.getByLabel("Local sign-in: any name"), someone());
  await page.keyboard.press("Enter");
  await expect(heading(page, "Leo turns eight")).toBeVisible();

  await press(page.getByRole("link", { name: "Add with details" }));
  await type(page.getByLabel("What is it?"), "A football");
  await press(button(page, "Save"));
  await expect(heading(page, "A football")).toBeVisible();

  await press(page.getByRole("link", { name: "Share this list" }));
  await press(page.getByRole("button", { name: /^1 idea/ }));
  await press(page.getByRole("switch", { name: "Also show new ideas" }), "Space");
  await expect(page.getByRole("button", { name: /^1 idea/ })).toContainText("stay private");
  await expect(page.getByRole("checkbox", { name: "A football" })).toBeChecked();
  await press(button(page, "Copy link"));
  await addressOn(page);
  await tabTo(button(page, "Copy link"));

  await pressBefore(page.getByRole("link", { name: "Leo turns eight" }));
  await press(page.getByRole("link", { name: "See what was chosen" }));
  await expect(heading(page, "What was chosen")).toBeFocused();
  await press(button(page, "Show it"));
  await expect(page.getByText("1 of 1 still available")).toBeVisible();
  await expectFocusKept(page);
});

test("a gift is wrapped without any movement for those who asked for less", async ({ browser }) => {
  const { links } = await seedLeo(withTelescope);
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const page = await (await browser.newContext({ reducedMotion })).newPage();
    const moved: string[] = [];
    await page.exposeFunction("onMoved", (name: string) => void moved.push(name));
    await page.addInitScript(() => {
      const { onMoved } = window as unknown as { onMoved: (name: string) => void };
      addEventListener("animationend", ({ animationName }) => onMoved(animationName), true);
    });
    await page.goto(addressOf(links.family));
    if (reducedMotion === "no-preference") {
      await button(page, "I’ll get this: Moon").click();
      await expect.poll(() => moved).toContain("tie");
    } else {
      await button(page, "I’ll chip in: A telescope fund").click();
      await page.getByLabel("Your part in EUR").fill("30");
      await button(page, "Pledge").click();
      await expect(page.getByText("You pledged €30", { exact: true })).toBeVisible();
      await page.waitForTimeout(1200);
      expect(moved).toEqual([]);
    }
  }
});
