import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  button,
  expectAccessible,
  heading,
  ideaRow,
  openAddress,
  openIdea,
  openLeosList,
  openPreview,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const card = (page: Page, name: string) => page.getByRole("article", { name });
const website = (within: Locator, host: string) =>
  within.getByRole("link", { name: `View website · ${host} (opens in a new tab)` });

async function startIdea(page: Page, title: string, kind: string) {
  await page.getByRole("link", { name: "Add with details" }).click();
  await field(page, "What is it?").fill(title);
  await page.getByRole("radio", { name: new RegExp(`^${kind}`) }).check();
}

test("ideas can leave room for whoever chooses them", async ({ page, browser }) => {
  await openLeosList(page);

  // It starts as one specific thing, until the organiser notices that others would do as well.
  await page.getByRole("link", { name: "Add with details" }).click();
  await field(page, "What is it?").fill("A warm jumper");
  await field(page, "Details (optional)").fill("Size 128");
  await page.getByRole("radio", { name: /^Something like this/ }).check();
  await expect(field(page, "What matters")).toHaveValue("Size 128");
  await field(page, "What matters").fill("");
  await button(page, "Save").click();
  await expect(field(page, "What matters")).toBeFocused();
  await expect(page.getByText("Say what matters, or choose “Exactly this”.")).toBeVisible();
  await expectAccessible(page);
  await field(page, "What matters").fill("Size 128\nNo wool");
  await button(page, "Save").click();
  await expect(ideaRow(page, "A warm jumper")).toContainText("Something like this");

  await startIdea(page, "Something for the garden", "Surprise me");
  await expect(button(page, "Add a shop link")).toHaveCount(0);
  await field(page, "Please avoid (optional)").fill("Gnomes");
  await field(page, "Budget in EUR").fill("20");
  await expectAccessible(page);
  await button(page, "Save").click();
  await expect(ideaRow(page, "Something for the garden")).toContainText("Budget €20");

  await startIdea(page, "A trip to the planetarium", "An experience");
  await field(page, "Where (optional)").fill("Bucharest");
  await field(page, "When (optional)").fill("A weekend in May");
  await button(page, "Add a website").click();
  await field(page, "Website 1").fill("https://planetarium.example.org/tickets");
  await expectAccessible(page);
  await button(page, "Save").click();
  const trip = ideaRow(page, "A trip to the planetarium");
  await expect(trip).toContainText("planetarium.example.org");
  await expectAccessible(page);

  // Editing starts with what was saved.
  await openIdea(page, "A trip to the planetarium");
  await expect(field(page, "Where (optional)")).toHaveValue("Bucharest");
  await button(page, "Save").click();

  await page.getByRole("link", { name: "Create a link" }).click();
  await field(page, "Name of the link").fill("Neighbours");
  await button(page, "Select all").click();
  await expectAccessible(page);
  await openPreview(page);
  await expect(card(page, "Something for the garden")).toContainText("I’ll choose something");
  await expect(card(page, "Something for the garden")).not.toContainText("Likes");
  await expect(card(page, "A warm jumper")).toContainText("No wool");
  await expectAccessible(page);
  await button(page, "Create a link").click();
  await expect(field(page, "Address of the link")).toHaveValue(/\/g\/.+#.{43}$/);
  const guest = await openAddress(browser, await field(page, "Address of the link").inputValue());
  await expect(card(guest, "A warm jumper")).toContainText("What matters");
  await expect(card(guest, "Something for the garden")).toContainText("Gnomes");
  await expectAccessible(guest);

  await button(guest, "I’ll get one like this: A warm jumper").click();
  await expect(guest.getByRole("status")).toHaveText(
    "A warm jumper is reserved for you. You still need to buy it.",
  );
  await button(guest, "I’ll choose something: Something for the garden").click();
  await expect(guest.getByRole("status")).toHaveText(
    "Something for the garden is reserved for you. You still need to find something and buy it.",
  );

  await website(card(guest, "A trip to the planetarium"), "planetarium.example.org").click();
  await expect(guest.getByText("Reserve “A trip to the planetarium” first?")).toBeFocused();
  await button(guest, "I’ll arrange this").click();
  await expect(guest.getByRole("status")).toHaveText(
    "A trip to the planetarium is reserved for you. You still need to arrange it.",
  );
  await button(guest, "I arranged it").click();
  await expect(guest.getByRole("status")).toHaveText("Marked as arranged.");
  await expect(heading(guest, "A trip to the planetarium")).toBeFocused();

  // Away from the list, a gift still says what was agreed.
  await guest.getByRole("link", { name: "My gifts" }).click();
  await expect(card(guest, "A trip to the planetarium")).toContainText("You arranged this");
  await expect(card(guest, "A warm jumper")).toContainText("No wool");
  await expect(card(guest, "Something for the garden")).toContainText("Budget €20");
  await expectAccessible(guest);
  await button(guest, "I haven’t arranged it after all").click();
  await expect(button(guest, "I arranged it")).toBeVisible();
});
