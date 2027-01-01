import { readFile } from "node:fs/promises";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { pngFile, turnedJpeg } from "../fixtures/files.ts";
import { unzip } from "../fixtures/unzip.ts";
import {
  addressOf,
  backToLeosList,
  button,
  expectAccessible,
  expectLoaded,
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
  expect(page.getByText("Picture added. Save to keep it.")).toBeVisible();

/** Answers uploads in place of our server, as soon as `when` is over. */
const answerUploads = (page: Page, status: number, body: object, when = Promise.resolve()) =>
  page.route("/api/pictures", async (route) => {
    await when;
    await route.fulfill({ status, json: body });
  });
const refuseUploads = (page: Page, status: number, code: string, when?: Promise<void>) =>
  answerUploads(page, status, { error: { code } }, when);

/** Adds a picture to an idea on the list that is open. */
async function addPicture(page: Page, title: string) {
  await openIdea(page, title);
  await chooser(page).setInputFiles(png());
  await button(page, "Save").click();
  await expectLoaded(ideaRow(page, title).locator("img"));
}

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

test("a guest enlarges a picture in its place", async ({ page, browser }) => {
  const { links } = await openLeosList(page);
  await addPicture(page, PUZZLE);
  const guest = await visit(browser, addressOf(links.family));
  const picture = button(guest, `Picture of ${PUZZLE}`);
  const width = async () => (await pictureOf(picture, PUZZLE).boundingBox())?.width ?? 0;
  await expectLoaded(pictureOf(picture, PUZZLE));
  await expect(picture).toHaveAttribute("aria-expanded", "false");
  const small = await width();

  await picture.press("Enter");
  await expect(picture).toHaveAttribute("aria-expanded", "true");
  await expect(picture).toBeFocused();
  await expect.poll(width).toBeGreaterThan(small * 1.5);
  await expectAccessible(guest);
  await picture.click();
  await expect(picture).toHaveAttribute("aria-expanded", "false");
  await expect.poll(width).toBe(small);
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
  const cancel = page.getByRole("link", { name: "Cancel" });
  const before = await cancel.boundingBox();
  await button(page, "Save").click();
  await expect(button(page, "Saving…")).toBeVisible();
  // The button beside it stays below the finger.
  expect((await cancel.boundingBox())!.x).toBe(before!.x);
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

test("a picture of a private idea is on a list only if it is copied there", async ({ page }) => {
  const { listId } = await openLeosList(page);
  await page.goto("/private/new");
  await page.getByLabel("Who is it for?").selectOption("Leo");
  await page.getByLabel("What is it?").fill("Silver ring");
  await expect(page.getByText("Only for you, unless you copy it to a list.")).toBeVisible();
  await chooser(page).setInputFiles(png());
  await added(page);
  await expectLoaded(pictureOf(page, "Silver ring"));
  await expectAccessible(page);
  await button(page, "Save").click();
  const ring = page.getByRole("article", { name: "Silver ring" });
  await expectLoaded(ring.locator("img"));
  await expectAccessible(page);

  const startCopy = async () => {
    await page.goto("/private");
    await page.getByRole("link", { name: "Copy to a list: Silver ring" }).click();
    await expect(heading(page, "Copy to a list")).toBeFocused();
    return page.getByRole("checkbox", { name: "Picture" });
  };
  const choice = await startCopy();
  await expect(choice).toBeChecked();
  await expectLoaded(page.locator("form img"));
  await expectAccessible(page);
  await choice.uncheck();
  await button(page, "Check the copy").click();
  await expect(page.getByLabel("What is it?")).toHaveValue("Silver ring");
  await expect(pictureOf(page, "Silver ring")).toHaveCount(0);
  await page.getByRole("link", { name: "Cancel" }).click();

  await startCopy();
  await button(page, "Check the copy").click();
  await expectLoaded(pictureOf(page.locator("form"), "Silver ring"));
  await button(page, "Save").click();
  await expectLoaded(ideaRow(page, "Silver ring").locator("img"));

  // From here on, each of the two has a picture of its own.
  await page.goto("/private");
  await ring.getByRole("link", { name: "Silver ring", exact: true }).click();
  await button(page, "Remove it").click();
  await button(page, "Save").click();
  await expect(ring).toBeVisible();
  await expect(ring.locator("img")).toHaveCount(0);
  await page.goto(`/lists/${listId}`);
  await expectLoaded(ideaRow(page, "Silver ring").locator("img"));
});

test("a copied list and the downloaded data come with the pictures", async ({ page }) => {
  await openLeosList(page, ["A kite", "A globe"]);
  await addPicture(page, PUZZLE);
  await addPicture(page, "A kite");
  await page.getByRole("link", { name: "Edit list details" }).click();
  await chooser(page).setInputFiles(png());
  await button(page, "Save").click();
  await expect(heading(page, "Leo's birthday")).toBeFocused();
  await page.goto(`${page.url()}/copy`);
  await page.getByLabel("Name of the list").fill("Leo turns five");
  await button(page, "Create the copy").click();
  await expect(heading(page, "Leo turns five")).toBeFocused();
  await expectLoaded(ideaRow(page, PUZZLE).locator("img"));
  await expectLoaded(ideaRow(page, "A kite").locator("img"));
  await expectLoaded(page.locator("img").first());

  await page.getByRole("link", { name: "Your account" }).click();
  const save = async () => {
    const started = page.waitForEvent("download");
    await button(page, "Download my data").press("Enter");
    const file = await started;
    await expect(page.getByText(`The file ${file.suggestedFilename()} is among`)).toBeVisible();
    return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
  };
  const zip = await save();
  expect(zip.name).toMatch(/^wishlist-20\d\d-\d\d-\d\d\.zip$/);
  const { "wishlist.json": text, ...pictures } = unzip(zip.content);
  const cover = "pictures/1 Leo's birthday.webp";
  const names = ["pictures/2 One space puzzle.webp", "pictures/3 A kite.webp"];
  expect(Object.keys(pictures)).toEqual([cover, ...names]);
  for (const picture of Object.values(pictures)) {
    expect(picture.toString("latin1", 0, 12)).toMatch(/^RIFF.{4}WEBP$/s);
  }
  type Saved = { lists: { cover: string | null; ideas: { picture: string | null }[] }[] };
  const namedIn = (json: Buffer) =>
    (JSON.parse(json.toString("utf8")) as Saved).lists.map((list) => [
      list.cover,
      ...list.ideas.map(({ picture }) => picture),
    ]);
  expect(namedIn(text!)).toEqual([
    [cover, ...names, null],
    [cover, ...names, null],
  ]);

  // Nobody has to do without the rest because of a picture.
  await page.route("/api/pictures/*/large", (route) => route.abort());
  const json = await save();
  expect(json.name).toMatch(/\.json$/);
  await expect(page.getByRole("alert")).toContainText("3 of your pictures are missing");
  await expectAccessible(page);
  expect(namedIn(json.content)[0]).toEqual(["missing", "missing", "missing", null]);
});

test("a cover is on the tag of the list, for everyone who opens it", async ({ page, browser }) => {
  const { listId, links } = await openLeosList(page);
  const guest = await visit(browser, addressOf(links.class));
  const cover = guest.locator(".cover img");
  await expect(cover).toHaveCount(0);

  await page.getByRole("link", { name: "Edit list details" }).click();
  await chooser(page).setInputFiles(png());
  await added(page);
  await expectLoaded(pictureOf(page, "Leo's birthday"));
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(heading(page, "Leo's birthday")).toBeFocused();
  await expectLoaded(page.locator("img"));
  await expectAccessible(page);

  await returnToTab(guest);
  await expectLoaded(cover);
  await expectAccessible(guest);
  await expectLoaded((await visit(browser, addressOf(links.leo))).locator(".cover img"));

  await page.getByRole("link", { name: "My lists" }).click();
  await expectLoaded(page.locator("li img"));
  await page.goto(`/lists/${listId}/links/new`);
  await page.getByRole("checkbox", { name: "Moon" }).check();
  await openPreview(page);
  await expectLoaded(page.locator(".cover img"));

  await page.goto(`/lists/${listId}/edit`);
  await button(page, "Remove it").click();
  await button(page, "Save").click();
  await expect(heading(page, "Leo's birthday")).toBeFocused();
  await expect(page.locator("img")).toHaveCount(0);
  await returnToTab(guest);
  await expect(cover).toHaveCount(0);
  await expect(heading(guest, "Leo's birthday")).toBeVisible();
});
