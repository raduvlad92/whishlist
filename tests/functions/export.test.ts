import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { withTelescope } from "../fixtures/leo.ts";
import { simpleWish, withOwners } from "./owners.ts";

const { data, wishes, imports, privateIdeas } = api.owner;

async function withExport() {
  const context = await withOwners(withTelescope);
  const { owner, listId } = context;
  const overview = (who = owner) => who.query(data.overview, {});
  const exported = async (who = owner) => (await who.query(data.list, { listId }))!;
  return { ...context, overview, exported };
}

test("the file has everything the organiser entered, in words", async () => {
  const { owner, listId, overview, exported, closeList } = await withExport();
  const wish = {
    ...simpleWish("Night light"),
    kind: "similar" as const,
    note: "For the camping trip",
    terms: [{ name: "must" as const, text: "Batteries" }],
    tags: ["camping"],
    options: [
      {
        id: null,
        label: "",
        price: { amountMinor: 1_050, currency: "EUR" as const },
        offers: [
          { id: null, url: "https://example.com/light", price: null },
          {
            id: null,
            url: "https://example.org/light",
            price: { amountMinor: 900, currency: "EUR" as const },
          },
        ],
      },
    ],
  };
  await owner.mutation(wishes.add, { listId, wish });
  const kite = await owner.mutation(wishes.add, { listId, wish: simpleWish("Kite") });
  await owner.mutation(wishes.withdraw, { wishId: kite, revision: 1 });
  await owner.mutation(imports.start, {
    listId,
    draftKey: "paste",
    text: "Lamp https://example.com/lamp",
  });
  await owner.mutation(privateIdeas.add, {
    idea: {
      profileName: "Grandma",
      title: "Slippers",
      details: "Size 38",
      price: { amountMinor: 2_500, currency: "EUR" },
      url: "https://example.com/slippers",
      note: "Red ones",
      date: "2027-05-01",
      tags: ["warm"],
    },
  });

  const { listIds, ...rest } = await overview();
  expect(listIds).toEqual([listId]);
  expect(rest).toEqual({
    memberSince: expect.stringMatching(/^20\d\d-.*Z$/),
    people: ["Leo", "Grandma"],
    privateIdeas: [
      {
        title: "Slippers",
        for: "Grandma",
        details: "Size 38",
        price: { amount: "25.00", currency: "EUR" },
        shop: "https://example.com/slippers",
        picture: null,
        note: "Red ones",
        date: "2027-05-01",
        tags: ["warm"],
        status: "open",
        settledAt: null,
        addedAt: expect.any(String),
      },
    ],
  });

  const file = await exported();
  expect(file).toMatchObject({
    title: "Leo's birthday",
    for: "Leo",
    state: "active",
    closedAt: null,
  });
  expect(file.ideas.map(({ title, removed }) => ({ title, removed }))).toEqual([
    { title: "One space puzzle", removed: false },
    { title: "A telescope fund", removed: false },
    { title: "Night light", removed: false },
    { title: "Kite", removed: true },
  ]);
  expect(file.ideas[2]).toMatchObject({
    type: "similar",
    note: "For the camping trip",
    details: { must: "Batteries" },
    tags: ["camping"],
    options: [
      {
        name: "",
        price: { amount: "10.50", currency: "EUR" },
        shops: [
          { address: "https://example.com/light", price: null },
          { address: "https://example.org/light", price: { amount: "9.00", currency: "EUR" } },
        ],
      },
    ],
  });
  expect(file.links.find(({ name }) => name === "Class parents")).toMatchObject({
    for: "guest",
    turnedOff: false,
    ideas: ["One space puzzle"],
  });
  expect(file.undecidedLinks).toEqual(["Lamp https://example.com/lamp"]);

  await closeList();
  const closed = await exported();
  expect(closed).toMatchObject({ state: "closed", closedAt: expect.any(String) });
  expect(closed.links.every(({ turnedOff }) => turnedOff)).toBe(true);
});

test("the file neither changes when a gift is chosen nor opens the list", async () => {
  const { links, exchange, reserve, leaveName, overview, exported } = await withExport();
  const before = JSON.stringify([await overview(), await exported()]);
  for (const { publicId, secret } of Object.values(links)) {
    expect(before).not.toContain(publicId);
    expect(before).not.toContain(secret);
  }
  const parent = (await exchange(links.class))!;
  const result = await reserve(links.class, parent, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  await leaveName(parent, result.receipt, "Maria");
  expect(JSON.stringify([await overview(), await exported()])).toBe(before);
});

test("nobody gets anyone else's data", async () => {
  const { t, listId, stranger, overview } = await withExport();
  expect(await stranger.query(data.list, { listId })).toBeNull();
  expect(await overview(stranger)).toMatchObject({ people: [], privateIdeas: [], listIds: [] });
  await expect(t.query(data.overview, {})).rejects.toThrow("Not signed in");
  await expect(t.query(data.list, { listId })).rejects.toThrow("Not signed in");
});
