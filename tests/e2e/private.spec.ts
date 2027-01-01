import { expect, type Page, test } from "@playwright/test";
import type { FunctionArgs } from "convex/server";
import { api } from "../../convex/_generated/api.js";
import { ownerClient, seedLeo } from "../backend.ts";
import {
  addressOf,
  button,
  expectAccessible,
  heading,
  ideaRow,
  openLeosList,
  shop,
  showIdeas,
  showOptions,
  signIn,
  someone,
} from "./page.ts";

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const names = (page: Page) => page.getByRole("article").getByRole("heading");
const card = (page: Page, name: string) => page.getByRole("article", { name });

type Idea = FunctionArgs<typeof api.owner.privateIdeas.add>["idea"];
const blank = { title: "", details: "", price: null, url: "", note: null, date: null, tags: [] };

/** Saves ideas without going through the form. The last one is the newest. */
async function save(owner: string, ideas: (Partial<Idea> & { profileName: string })[]) {
  const client = await ownerClient(owner);
  await client.mutation(api.owner.account.ensure, {});
  for (const idea of ideas) {
    await client.mutation(api.owner.privateIdeas.add, { idea: { ...blank, ...idea } });
  }
}

const NINE = [
  { profileName: "Mia", title: "Wooden train" },
  { profileName: "Mia", title: "Blue scarf" },
  { profileName: "Mia", title: "Puppet theatre" },
  { profileName: "Anna", title: "Silver ring", tags: ["Anniversary"] },
  { profileName: "Anna", note: "A weekend by the sea" },
  { profileName: "Grandpa Ion", url: "https://tools.example.com/garden-shears" },
  { profileName: "Leo", title: "Telescope" },
  { profileName: "Leo", title: "Whale book", tags: ["Rainy days"] },
  { profileName: "Leo", title: "Rain boots" },
];

test("an idea for someone without an account can be saved, bought and deleted", async ({
  page,
}) => {
  await page.goto("/private");
  await signIn(page, someone());
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await expectAccessible(page);

  await link(page, "Save an idea").click();
  await expect(heading(page, "Save an idea")).toBeFocused();
  await button(page, "Save").click();
  await expect(page.getByLabel("Who is it for?")).toBeFocused();
  await expect(page.getByText("Add a name, a link or a note.")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Who is it for?").fill("Anna");
  await page.getByLabel("Private note").fill("Likes the sea\nMaybe a weekend away");
  await button(page, "Save").click();
  await expect(heading(page, "Private ideas")).toBeFocused();
  await expect(card(page, "Likes the sea")).toContainText("For Anna");
  await expect(card(page, "Likes the sea")).toContainText("Maybe a weekend away");

  // The next one is for the same person, and starts as nothing but a link.
  await link(page, "Save an idea").click();
  await page.getByLabel("Who is it for?").selectOption("Anna");
  await page
    .getByLabel("Link from a shop")
    .fill("https://jeweller.example.com/silver-ring?utm_source=chat");
  await button(page, "Save").click();
  await expect(names(page)).toHaveText(["Silver ring", "Likes the sea"]);
  await link(page, "Silver ring").click();
  await page.getByLabel("Details").fill("Size 54");
  await page.getByLabel("Price or budget").fill("80,50");
  await page.getByLabel("Currency").selectOption("EUR");
  await page.getByLabel("Date").fill("2027-05-02");
  await expectAccessible(page);
  await button(page, "Save").click();
  const ring = card(page, "Silver ring");
  await expect(ring).toContainText("Size 54");
  await expect(ring).toContainText("€80.50");
  await expect(ring).toContainText("For Anna · May 2, 2027");
  await expect(shop(ring, "jeweller.example.com")).toHaveAttribute(
    "href",
    "https://jeweller.example.com/silver-ring",
  );
  await expectAccessible(page);

  await button(page, "Mark as bought: Silver ring").click();
  await expect(page.getByRole("status")).toHaveText("Silver ring is now under “Bought”.");
  await expect(heading(page, "Likes the sea")).toBeFocused();
  await expect(ring.getByText(/^Bought on /)).toBeVisible();
  await button(page, "Dismiss: Likes the sea").click();
  await expect(page.getByText("Nothing open here.")).toBeVisible();
  await expect(heading(page, "Still open")).toBeFocused();
  await expectAccessible(page);
  await page.reload();
  await expect(names(page)).toHaveText(["Silver ring", "Likes the sea"]);
  await button(page, "Open again: Silver ring").click();
  await expect(page.getByText(/^Bought on /)).toHaveCount(0);

  await button(page, "Delete Likes the sea").click();
  await expect(page.getByText("Delete this idea for good?")).toBeFocused();
  await expectAccessible(page);
  await button(page, "Keep it").click();
  await expect(button(page, "Delete Likes the sea")).toBeFocused();
  await button(page, "Delete Likes the sea").click();
  await button(page, "Yes, delete it").click();
  await expect(names(page)).toHaveText(["Silver ring"]);
  await expect(page.getByRole("status")).toHaveText("Likes the sea was deleted.");
  await expect(heading(page, "Still open")).toBeFocused();
});

test("someone new can be added next to the people already known", async ({ page }) => {
  await openLeosList(page);
  await page.goto("/private/new");
  const who = page.getByLabel("Who is it for?");
  await expect(who.getByRole("option")).toHaveText(["Choose a person", "Leo", "Someone new"]);
  await page.getByLabel("What is it?").fill("Garden shears");
  await who.selectOption("Someone new");
  await button(page, "Save").click();
  await expect(page.getByLabel("Nickname")).toBeFocused();
  await expectAccessible(page);
  await page.getByLabel("Nickname").fill("Grandpa Ion");
  await button(page, "Save").click();
  await expect(card(page, "Garden shears")).toContainText("For Grandpa Ion");

  await link(page, "Garden shears").click();
  await expect(who.locator("option:checked")).toHaveText("Grandpa Ion");
});

test("private ideas are found by person, by tag and by what is in them", async ({ page }) => {
  const { owner } = await seedLeo();
  await save(owner, NINE);
  await page.goto("/private");
  await signIn(page, owner);
  await expect(names(page)).toHaveCount(9);
  await button(page, "Mark as bought: Telescope").click();
  await expect(names(page).last()).toHaveText("Telescope");

  const search = page.getByLabel("Find an idea");
  await search.fill("tools.example");
  await expect(names(page)).toHaveText(["Garden shears"]);
  // What was bought is found as well.
  await search.fill("leo");
  await expect(names(page)).toHaveText(["Rain boots", "Whale book", "Telescope"]);
  await search.fill("");
  await button(page, "Sort and filter").click();
  await page.getByLabel("Tag").selectOption("Rainy days");
  await expect(names(page)).toHaveText(["Whale book"]);
  await button(page, "Show all").click();
  await page.getByLabel("Person").selectOption("Anna");
  await expect(names(page)).toHaveText(["A weekend by the sea", "Silver ring"]);
  await expect(page.getByText("Showing 2 of 9 ideas.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bought" })).toHaveCount(0);
  await expectAccessible(page);

  // Focus never lands on an idea that is filtered out.
  await button(page, "Dismiss: Silver ring").click();
  await expect(heading(page, "A weekend by the sea")).toBeFocused();

  // Whoever signs in next in this tab starts without any trace of this.
  await button(page, "Sign out").click();
  const next = someone();
  await save(next, NINE);
  await signIn(page, next);
  await expect(page).toHaveURL("/private");
  await expect(names(page)).toHaveCount(9);
  await expect(page.getByText("Showing")).toHaveCount(0);
});

test("a copy on a list never carries anything private", async ({ page, browser }) => {
  const { owner, links } = await openLeosList(page);
  await save(owner, [
    {
      profileName: "Anna",
      title: "Silver ring",
      details: "Size 54",
      price: { amountMinor: 8_050, currency: "EUR" },
      url: "https://jeweller.example.com/silver-ring",
      note: "Tom must not find out",
      date: "2027-05-02",
      tags: ["Anniversary"],
    },
  ]);
  await page.goto("/private");
  await button(page, "Mark as bought: Silver ring").click();
  await expect(page.getByText(/^Bought on /)).toBeVisible();
  const before = await card(page, "Silver ring").innerText();

  await link(page, "Copy to a list: Silver ring").click();
  await expect(heading(page, "Copy to a list")).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Price or budget" })).not.toBeChecked();
  await expect(page.getByText("Tom must not find out")).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("checkbox", { name: "Shop link" }).uncheck();
  await button(page, "Check the copy").click();

  await expect(heading(page, "Check the copy")).toBeFocused();
  await expect(page.getByLabel("What is it?")).toHaveValue("Silver ring");
  await expect(page.getByRole("button", { name: /^More options/ })).toContainText("Size 54");
  await showOptions(page);
  await expect(page.getByLabel("Details")).toHaveValue("Size 54");
  await expect(page.getByLabel("Price in EUR")).toHaveValue("");
  await expect(page.getByLabel("Anything else to know?")).toHaveValue("");
  await expect(page.getByLabel("Tags", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Link from a shop")).toHaveValue("");
  await expectAccessible(page);
  await page.getByLabel("Anything else to know?").fill("Any silver ring is fine");
  await button(page, "Save").click();
  await expect(ideaRow(page, "Silver ring")).toContainText("Only you see this");

  // This link shows it only once the organiser selects it there.
  await link(page, "Family").click();
  await link(page, "Change").click();
  await showIdeas(page);
  await page.getByRole("checkbox", { name: "Silver ring" }).check();
  await button(page, "Save").click();
  await expect(heading(page, "Family")).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  const received: string[] = [];
  guest.on("response", async (response) => {
    if (response.url().includes("/api/")) received.push(await response.text().catch(() => ""));
  });
  await guest.goto(addressOf(links.family));
  await expect(heading(guest, "Silver ring")).toBeVisible();
  await expect(guest.getByText("Any silver ring is fine")).toBeVisible();
  await expect.poll(() => received.join()).toContain("Silver ring");
  const everything = received.join() + (await guest.content());
  // Random IDs may contain any four digits, so numbers are looked for the way they would be sent.
  const price = ["80.50", '"amountMinor":8050'];
  const date = ["2027-05-02", "May 2, 2027"];
  for (const secret of [...price, ...date, "Tom", "Anniversary", "Anna", "jeweller", "ought on"]) {
    expect(everything).not.toContain(secret);
  }

  await page.goto("/private");
  await expect(card(page, "Silver ring")).toBeVisible();
  expect(await card(page, "Silver ring").innerText()).toBe(before);
});

test("copying needs a list, and asks which one if there are several", async ({ page }) => {
  const name = someone();
  await save(name, [{ profileName: "Anna", note: "Tom must not find out" }]);
  await page.goto("/private");
  await signIn(page, name);
  await link(page, "Copy to a list: Tom must not find out").click();
  await expect(page.getByText("You have no open list to copy it to.")).toBeVisible();
  await expect(link(page, "Start a new list")).toBeVisible();
  await expectAccessible(page);

  const client = await ownerClient(name);
  for (const title of ["Birthday", "Christmas"]) {
    const fields = {
      profileName: "Mia",
      currency: "EUR",
      occasionDate: null,
      theme: "calm",
    } as const;
    const list = { title, ...fields };
    await client.mutation(api.owner.lists.create, { draftKey: title, list, wishes: [] });
  }
  await page.reload();
  const which = page.getByLabel("Which list?");
  await expect(which.locator("option:checked")).toHaveText("Choose a list");
  // The note is all there is, so nothing can be copied. It does not turn into a name either.
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await button(page, "Check the copy").click();
  await expect(which).toBeFocused();
  await expect(page.getByText("Choose a list.", { exact: true })).toBeVisible();
  await expectAccessible(page);
  await which.selectOption("Christmas · For Mia");
  await button(page, "Check the copy").click();
  await expect(page.getByLabel("What is it?")).toHaveValue("");
  await expect(page.getByText("Only you can see this until you share the list.")).toBeVisible();
  await link(page, "Cancel").click();
  await expect(heading(page, "Private ideas")).toBeFocused();
});
