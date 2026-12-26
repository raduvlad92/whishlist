import { type Browser, expect, type Page, test } from "@playwright/test";
import { internal } from "../../convex/_generated/api.js";
import { mailsTo, runMutation, seedLeo } from "../backend.ts";
import { addressOf, button, expectAccessible, heading, openAddress, someone } from "./page.ts";

test.beforeAll(() => runMutation(internal.testing.forgetOldMails, {}));
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const puzzle = (page: Page) => page.getByRole("article", { name: "One space puzzle" });
const email = (page: Page) => page.getByLabel("Your email address");
/** Without capital letters, because we write to everybody without them. */
const newAddress = (start = "guest") => `${start}-${someone()}@example.com`.toLowerCase();
const sent = (address: string) => `The link is on its way to ${address}.`;

/** Somebody who has just chosen something. */
async function chooseMars(browser: Browser) {
  const { links } = await seedLeo();
  const page = await openAddress(browser, addressOf(links.class));
  await button(page, "I’ll get this: Mars").click();
  await expect(puzzle(page)).toContainText("Reserved for you");
  return page;
}

async function leave(page: Page, address: string) {
  await button(page, "Email me the link").press("Enter");
  await expect(email(page)).toBeFocused();
  await email(page).fill(address);
  await email(page).press("Enter");
}

/** Waits for that many emails and returns the last one, with the addresses in it. */
async function nextMail(address: string, count = 1) {
  await expect.poll(async () => (await mailsTo(address)).length).toBe(count);
  const { subject, text } = (await mailsTo(address)).at(-1)!;
  const [link, page] = text.match(/https?:\S+/g)!;
  const reference = new URL(page!).hash.slice(1);
  return { subject, text, link: link!, page: page!, reference };
}

test("a link by email opens the gift anywhere, and there can be another one", async ({
  browser,
}) => {
  const app = await chooseMars(browser);
  await leave(app, "maria@home");
  await expect(app.getByText("That doesn’t look like an email address.")).toBeVisible();
  await expect(email(app)).toBeFocused();
  await expectAccessible(app);
  const address = newAddress();
  await email(app).fill(address);
  await app.getByRole("checkbox", { name: /^Remind me once, in two days/ }).check();
  await button(app, "Send the link").press("Enter");
  await expect(app.getByText(sent(address))).toBeFocused();
  await expect(puzzle(app)).toContainText(/We’ll remind you once, on \w+day/);
  await expectAccessible(app);

  const first = await nextMail(address);
  expect(first.subject).toBe("Your private link to your gift");
  expect(first.text).not.toMatch(/Leo|puzzle|Mars|guest-/);
  await expect(puzzle(app)).toContainText(`Your reference is ${first.reference}.`);

  const laptop = await openAddress(browser, first.link);
  await button(laptop, "Open my gift").press("Enter");
  await expect(heading(laptop, "My gifts")).toBeFocused();
  expect(new URL(laptop.url()).hash).toBe("");
  // Whoever has the link does not learn the whole address.
  await expect(puzzle(laptop)).toContainText("Emails about this gift go to g…@example.com.");
  expect(await laptop.content()).not.toContain(address);

  const phone = await openAddress(browser, first.link);
  await button(phone, "Open my gift").press("Enter");
  await expect(heading(phone, "This link doesn’t work any more")).toBeFocused();
  await expectAccessible(phone);
  // Loading the page again keeps the way to a new link.
  await phone.reload();
  await expect(heading(phone, "Get a new link by email")).toBeFocused();
  await email(phone).fill(address);
  await email(phone).press("Enter");
  await expect(phone.getByText("a new link is on its way")).toBeFocused();
  const second = await nextMail(address, 2);
  expect(second.link).not.toBe(first.link);
  await phone.goto(second.link);
  await button(phone, "Open my gift").press("Enter");
  await expect(puzzle(phone)).toContainText("Reserved for you");
});

test("a reference and an address are enough for a new link, or to delete it", async ({
  browser,
}) => {
  const app = await chooseMars(browser);
  const address = newAddress();
  await leave(app, address);
  const { reference } = await nextMail(address);

  const laptop = await openAddress(browser, "/my-gifts");
  await expect(heading(laptop, "No gifts in this browser")).toBeVisible();
  await button(laptop, "Get a link by email").press("Enter");
  await expect(heading(laptop, "Get a new link by email")).toBeFocused();
  await button(laptop, "Send me a new link").press("Enter");
  await expect(laptop.getByText("That doesn’t look like an email address.")).toBeVisible();
  await expect(laptop.getByText("A reference has eight letters and digits")).toBeVisible();
  await expect(email(laptop)).toBeFocused();
  await email(laptop).fill(address);
  await button(laptop, "Send me a new link").press("Enter");
  await expect(laptop.getByLabel("Reference")).toBeFocused();
  await expectAccessible(laptop);
  await laptop.getByLabel("Reference").fill(reference.toLowerCase().replace("-", " "));
  await laptop.getByLabel("Reference").press("Enter");
  await expect(laptop.getByText("a new link is on its way")).toBeFocused();
  await expectAccessible(laptop);
  const { page } = await nextMail(address, 2);

  await laptop.goto(page);
  await email(laptop).fill(address);
  await button(laptop, "Delete my address").press("Enter");
  await expect(laptop.getByText("Delete this address?")).toBeFocused();
  await expectAccessible(laptop);
  await laptop.keyboard.press("Escape");
  await expect(button(laptop, "Delete my address")).toBeFocused();
  await button(laptop, "Delete my address").press("Enter");
  await button(laptop, "Yes, delete it").press("Enter");
  await expect(laptop.getByText("it’s deleted now")).toBeFocused();
  await laptop.getByRole("link", { name: "My gifts" }).click();
  await expect(heading(laptop, "No gifts in this browser")).toBeVisible();

  await app.goto("/my-gifts");
  await expect(puzzle(app)).toContainText("Reserved for you");
  await expect(button(app, "Email me the link")).toBeVisible();
});

test("a guest can change their mind about emails", async ({ browser }) => {
  const app = await chooseMars(browser);
  await button(app, "Email me the link").press("Enter");
  await email(app).press("Escape");
  await expect(button(app, "Email me the link")).toBeFocused();
  const address = newAddress();
  await leave(app, address);
  await expect(app.getByText(sent(address))).toBeFocused();
  await button(app, "Remind me in two days").press("Enter");
  await expect(app.getByText("We’ll remind you once, on")).toBeFocused();
  await button(app, "Don’t remind me").press("Enter");
  await expect(app.getByText("You won’t get a reminder.")).toBeFocused();
  await expect(button(app, "Remind me in two days")).toBeVisible();
  await button(app, "Email me a new link").press("Enter");
  await expect(app.getByText("The link is on its way to g…@example.com.")).toBeFocused();
  await nextMail(address, 2);
  await button(app, "Delete my address").press("Enter");
  await expect(app.getByText("Your address is deleted. The gift is still yours.")).toBeFocused();
  await expect(button(app, "Email me the link")).toBeVisible();
  await expect(app.getByText("Emails about this gift")).toBeHidden();
});

test("a guest learns when an email can’t be sent", async ({ browser }) => {
  const app = await chooseMars(browser);
  const wrong = newAddress("refused");
  await leave(app, wrong);
  await expect(app.getByText(`Nothing could be sent to ${wrong}.`)).toBeFocused();
  await button(app, "Delete my address").press("Enter");

  await app.route("**/mail", async (route) => {
    await route.fetch();
    await route.abort();
  });
  const address = newAddress();
  await leave(app, address);
  await expect(app.getByText("We didn’t get an answer.")).toBeVisible();
  await expect(button(app, "Send the link")).toBeVisible();
  await expectAccessible(app);
  await app.unroute("**/mail");
  await nextMail(address);

  const other = await chooseMars(browser);
  const later = newAddress("broken");
  await leave(other, later);
  await expect(other.getByText(`We couldn’t send anything to ${later} yet.`)).toBeFocused();
});
