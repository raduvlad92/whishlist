import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import decodeQR from "qr/decode.js";
import { internal } from "../../convex/_generated/api.js";
import { runMutation } from "../backend.ts";
import {
  addressOn,
  backToLeosList,
  button,
  createLink,
  expectAccessible,
  heading,
  openAddress,
  openLeosList,
  openPreview,
  publishLink,
  returnToTab,
  save,
  showOptions,
  startSharing,
  unfold,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const link = (page: Page, name: string) => page.getByRole("link", { name });

/** The text that a phone would read from a picture of the screen. */
async function scan(page: Page, png: Buffer) {
  // A page of its own, because ours may not load pictures from anywhere else.
  const reader = await page.context().newPage();
  const { width, height, greys } = await reader.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const pen = canvas.getContext("2d")!;
      pen.drawImage(image, 0, 0);
      // One character per pixel. A list with millions of numbers takes far too long to hand over.
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      let greys = "";
      for (let i = 0; i < data.length; i += 4) greys += String.fromCharCode(data[i]!);
      return { width: canvas.width, height: canvas.height, greys };
    },
    `data:image/png;base64,${png.toString("base64")}`,
  );
  await reader.close();
  const data = new Uint8Array(greys.length * 4);
  for (let i = 0; i < greys.length; i++) data.fill(greys.charCodeAt(i), i * 4, i * 4 + 4);
  return decodeQR({ width, height, data });
}

test("a link can have a greeting and a last day", async ({ page, browser }) => {
  await openLeosList(page);
  await startSharing(page);
  await unfold(page, "Add a greeting");
  await page.getByLabel("Greeting", { exact: true }).fill("Thank you all!\nLeo loves space.");
  await showOptions(page);
  await page.getByLabel("Name of the link").fill("Neighbours");
  await page.getByLabel("Last day").fill("2020-01-01");
  await publishLink(page);
  await expect(page.getByLabel("Last day")).toBeFocused();
  await expect(page.getByText("Choose today or a later day.")).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("Last day").fill("2099-03-14");
  await openPreview(page);
  // Beside the preview, the same words are still in the form.
  await expect(page.getByText("Leo loves space.").last()).toBeVisible();
  await expect(page.getByText("Works until the end of March 14, 2099.")).toBeVisible();
  await expectAccessible(page);
  await publishLink(page);
  await expect(heading(page, "Neighbours")).toBeVisible();
  await expect(page.getByText("Works until the end of March 14, 2099.")).toBeVisible();
  await expectAccessible(page);

  const guest = await openAddress(browser, await addressOn(page));
  await expect(guest.getByText("Leo loves space.")).toBeVisible();
  await expect(guest.getByText("2099")).toHaveCount(0);
  await expectAccessible(guest);

  await link(page, "Change").click();
  await showOptions(page);
  await expect(page.getByLabel("Last day")).toHaveValue("2099-03-14");
  await unfold(page, /^Greeting/);
  await page.getByLabel("Greeting", { exact: true }).fill("See you on Sunday.");
  await save(page);
  await expect(heading(page, "Neighbours")).toBeVisible();
  await expect(page.getByText("See you on Sunday.")).toBeVisible();
  await returnToTab(guest);
  await expect(guest.getByText("See you on Sunday.")).toBeVisible();
});

test("a link that has ended can be opened again with a later day", async ({ page, browser }) => {
  await openLeosList(page);
  const address = await createLink(page, "Neighbours", ["Moon"]);
  const guest = await openAddress(browser, address);
  await expect(heading(guest, "One space puzzle")).toBeVisible();
  // Noon, so that it is the same day in every time zone in which this may run.
  const expiresAt = Date.UTC(2026, 0, 10, 12);
  const publicId = new URL(address).pathname.split("/")[2]!;
  await runMutation(internal.testing.setShare, { publicId, expiresAt });
  await returnToTab(guest);
  await expect(heading(guest, "This list isn’t available")).toBeVisible();

  const ended = page.getByText("Stopped working after January 10, 2026.");
  await expect(ended).toBeVisible();
  await expect(page.getByLabel("Address of the link")).toHaveCount(0);
  await expect(button(page, "Make a new address")).toHaveCount(0);
  await expectAccessible(page);
  await backToLeosList(page);
  await expect(ended).toBeVisible();
  await expectAccessible(page);
  await link(page, "Neighbours").click();

  await link(page, "Open it again").click();
  await save(page);
  await expect(page.getByText("Choose today or a later day.")).toBeVisible();
  await page.getByLabel("Last day").fill("");
  await save(page);
  expect(await addressOn(page)).toBe(address);
  await guest.reload();
  await expect(heading(guest, "One space puzzle")).toBeVisible();
});

test("the QR code leads to the link, on screen and as a picture", async ({ page }) => {
  await openLeosList(page);
  const address = await createLink(page, "Neighbours", ["Moon"]);
  await button(page, "QR code").press("Enter");
  const code = page.getByRole("img", { name: "QR code" });
  expect(await scan(page, await code.screenshot())).toBe(address);
  await expectAccessible(page);

  const download = page.waitForEvent("download");
  await button(page, "Save as a picture").click();
  const picture = await download;
  // The organiser's name for the link must not travel with the picture.
  expect(picture.suggestedFilename()).toBe("wishlist-qr.png");
  expect(await scan(page, await readFile(await picture.path()))).toBe(address);

  // The picture shows the old link, so it must not stay on the screen.
  await button(page, "Make a new address").click();
  await button(page, "Yes, make a new one").click();
  await expect(page.getByText("The old address no longer works.")).toBeVisible();
  await expect(code).toHaveCount(0);
  const fresh = await addressOn(page);
  expect(fresh).not.toBe(address);
  await button(page, "QR code").press("Enter");
  expect(await scan(page, await code.screenshot())).toBe(fresh);
});

test("phones offer their own menu for sharing", async ({ page }) => {
  await page.addInitScript(() => {
    const answers = [undefined, "AbortError", "NotAllowedError"];
    const shared: unknown[] = [];
    const share = async (data: unknown) => {
      shared.push(data);
      const name = answers[shared.length - 1];
      if (name) throw new DOMException("No", name);
    };
    Object.defineProperty(Navigator.prototype, "share", { value: share, configurable: true });
    Object.assign(globalThis, { shared });
  });
  await openLeosList(page);
  // The button that creates the link opens the menu as well.
  const url = await createLink(page, "Neighbours", ["Moon"]);
  // Not even the name of the list, because the message shows it to people without the link.
  const shared = () => page.evaluate(() => (globalThis as unknown as { shared: object[] }).shared);
  expect(await shared()).toEqual([{ title: "A list of gift ideas", url }]);
  await expect(page.getByText("Ready to send!")).toBeVisible();
  await expectAccessible(page);

  // Closing the menu again is not a mistake.
  const share = button(page, "Share");
  const status = page.getByRole("status").last();
  await share.click();
  await expect.poll(async () => (await shared()).length).toBe(2);
  await expect(status).toHaveText("");
  await share.click();
  await expect(status).toHaveText("That didn’t work. Copy the link instead.");
});

test("without such a menu there is no button for it", async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as Partial<Navigator>).share;
  });
  await openLeosList(page);
  await createLink(page, "Neighbours", ["Moon"]);
  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Share")).toHaveCount(0);
});
