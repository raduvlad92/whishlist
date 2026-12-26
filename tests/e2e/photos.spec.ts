import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { pngFile, turnedJpeg } from "../fixtures/files.ts";
import {
  addressOf,
  backToLeosList,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  openPreview,
  returnToTab,
  startIdea,
} from "./page.ts";

/** What people see of pictures. How they are kept and guarded is in pictures.spec.ts. */

const png = (width = 2000, height = 1000) => ({
  name: "photo.png",
  mimeType: "image/png",
  buffer: Buffer.from(pngFile(width, height)),
});
const PUZZLE = "One space puzzle";
const chooser = (page: Page) => page.getByLabel(/^(Add a picture|Use another one)$/);
const pictureOf = (within: Page | Locator, title: string) =>
  within.getByRole("img", { name: `Picture of ${title}`, exact: true });
const added = (page: Page) =>
  expect(page.getByText("Picture added. Save the idea to keep it.")).toBeVisible();

/** Whether the file arrived, and not only the place for it. */
async function expectLoaded(image: Locator) {
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
}

/** Answers uploads in place of our server, as soon as `when` is over. */
const answerUploads = (page: Page, status: number, body: object, when = Promise.resolve()) =>
  page.route("/api/pictures", async (route) => {
    await when;
    await route.fulfill({ status, json: body });
  });
const refuseUploads = (page: Page, status: number, code: string, when?: Promise<void>) =>
  answerUploads(page, status, { error: { code } }, when);

const visit = async (browser: Browser, address: string) => {
  const page = await openAddress(browser, address);
  await expect(heading(page, PUZZLE)).toBeVisible();
  return page;
};

test("a picture appears wherever the idea does, until it is removed", async ({ page, browser }) => {
  const { links } = await openLeosList(page, ["A kite"]);
  await openIdea(page, PUZZLE);
  await chooser(page).setInputFiles(png());
  // Nobody has to wait for it.
  await page.getByLabel("Note for guests").fill("He loves the Moon.");
  await added(page);
  await expect(page.getByLabel("Note for guests")).toHaveValue("He loves the Moon.");
  await expectLoaded(pictureOf(page.locator("form"), PUZZLE));
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(ideaRow(page, PUZZLE)).toContainText("Saved");
  await expectLoaded(ideaRow(page, PUZZLE).locator("img"));
  await expect(ideaRow(page, "A kite").locator("img")).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole("link", { name: "Create a link" }).click();
  await page.getByRole("checkbox", { name: "Moon" }).check();
  await openPreview(page);
  await expectLoaded(pictureOf(page, PUZZLE));

  const leo = await visit(browser, addressOf(links.leo));
  await expectLoaded(pictureOf(leo, PUZZLE));
  const guest = await visit(browser, addressOf(links.family));
  await expectLoaded(pictureOf(guest, PUZZLE));
  await expectAccessible(guest);
  await button(guest, "I’ll get this: Moon").click();
  await expect(guest.getByText("Reserved for you", { exact: true })).toBeVisible();
  await expectLoaded(pictureOf(guest, PUZZLE));
  await expectAccessible(guest);

  await page.goto(page.url().replace(/links\/.*$/, ""));
  await openIdea(page, PUZZLE);
  await button(page, "Remove it").press("Enter");
  await expect(chooser(page)).toBeFocused();
  await expect(pictureOf(page, PUZZLE)).toHaveCount(0);
  await button(page, "Save").click();
  await expect(ideaRow(page, PUZZLE)).toContainText("Saved");
  await returnToTab(guest);
  await expect(pictureOf(guest, PUZZLE)).toHaveCount(0);
});

test("only a small, upright copy without its history leaves the device", async ({ page }) => {
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async (address, options) => {
      if (options?.body instanceof Blob) {
        const bytes = new Uint8Array(await options.body.arrayBuffer());
        Object.assign(window, { sent: Array.from(bytes) });
      }
      return send(address, options);
    };
  });
  const sent = async () =>
    Buffer.from(await page.evaluate(() => (window as unknown as { sent: number[] }).sent));
  await openLeosList(page);
  await openIdea(page, PUZZLE);
  await chooser(page).setInputFiles(png());
  await added(page);
  const jpeg = await sent();
  expect(jpeg.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  expect(jpeg.includes("Maria")).toBe(false);

  const shown = pictureOf(page.locator("form"), PUZZLE);
  await expect(shown).toHaveAttribute("width", "960");
  await expect(shown).toHaveAttribute("height", "480");
  const photo = turnedJpeg(jpeg);
  await chooser(page).setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(shown).toHaveAttribute("width", "480");
  await expect(shown).toHaveAttribute("height", "960");
  expect((await sent()).includes("Exif")).toBe(false);
});

test("an idea can always be saved, whatever happens to its picture", async ({ page }) => {
  await openLeosList(page);
  await startIdea(page, "A globe", "Exactly this");
  await chooser(page).setInputFiles({ ...png(), buffer: Buffer.from("Not a picture") });
  await expect(page.getByText("We can’t use that file.")).toBeVisible();
  for (const [status, code, message] of [
    [409, "pictures_paused", "Pictures can’t be added at the moment."],
    [429, "too_many_pictures", "You can add up to 100 pictures a day."],
    [503, "temporary", "We couldn’t add the picture."],
  ] as const) {
    await refuseUploads(page, status, code);
    await chooser(page).setInputFiles(png());
    await expect(page.getByText(message)).toBeVisible();
    await page.unroute("/api/pictures");
  }
  await expectAccessible(page);

  // Saving waits for a picture that is on its way, and says so if it does not arrive.
  let fail = () => {};
  await refuseUploads(page, 503, "temporary", new Promise((resolve) => (fail = resolve)));
  await chooser(page).setInputFiles(png());
  await expect(page.getByText("Adding the picture…")).toBeVisible();
  await button(page, "Save").click();
  await expect(button(page, "Saving…")).toBeVisible();
  fail();
  await expect(page.getByRole("alert")).toContainText("We couldn’t add the picture.");
  await button(page, "Save").click();
  await expect(ideaRow(page, "A globe")).toContainText("Saved");
  await expect(ideaRow(page, "A globe").locator("img")).toHaveCount(0);

  await page.unroute("/api/pictures");
  await openIdea(page, "A globe");
  await chooser(page).setInputFiles(png());
  await button(page, "Save").click();
  await expectLoaded(ideaRow(page, "A globe").locator("img"));
});

test("a picture that was not saved waits with the other changes", async ({ page }) => {
  await openLeosList(page);
  await openIdea(page, PUZZLE);
  await chooser(page).setInputFiles(png());
  await added(page);
  await backToLeosList(page);
  await openIdea(page, PUZZLE);
  await expect(page.getByText("These are your unsaved changes.")).toBeVisible();
  await expectLoaded(pictureOf(page.locator("form"), PUZZLE));
  await button(page, "Discard").click();
  await expect(pictureOf(page, PUZZLE)).toHaveCount(0);

  // One that waited for more than a day is gone.
  await answerUploads(page, 200, { id: "gone", width: 960, height: 480 });
  await chooser(page).setInputFiles(png());
  await added(page);
  await button(page, "Save").click();
  await expect(page.getByRole("alert")).toContainText("The picture waited too long to be saved");
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(ideaRow(page, PUZZLE)).toContainText("Saved");
});
