import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { ListView } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import type { Kind, Term } from "../../shared/kinds.ts";
import type { Price } from "../../shared/money.ts";
import { editable, plain, plainLink, refused, simpleWish, withOwners } from "./owners.ts";

const site = (url: string) => ({ id: null, url, price: null });
const euro = (amount: number): Price => ({ amountMinor: amount * 100, currency: "EUR" });
type Option = { label?: string; price?: Price; offers?: ReturnType<typeof site>[] };
const wish = (kind: Kind, title: string, terms: Term[], option: Option = {}) => ({
  ...simpleWish(title),
  kind,
  terms,
  options: [{ ...plain, ...option }],
});

const JUMPER = wish("similar", "A warm jumper", [{ name: "must", text: "Size 128\nNo wool" }], {
  price: euro(30),
  offers: [site("https://example.com/jumper")],
});
const GARDEN = wish(
  "surprise",
  "Something for the garden",
  [
    { name: "likes", text: "Bees and butterflies" },
    { name: "avoid", text: "Gnomes" },
  ],
  { price: euro(20) },
);
const TRIP = wish(
  "experience",
  "A trip to the planetarium",
  [
    { name: "where", text: "Bucharest" },
    { name: "when", text: "A weekend in May" },
  ],
  { price: euro(25), offers: [site("https://planetarium.example.org/tickets")] },
);

/** Leo's list with one more idea of each type, all of them on the class link. */
async function withKinds() {
  const context = await withOwners();
  const { t, owner, listId, links, list, openAs } = context;
  for (const idea of [JUMPER, GARDEN, TRIP]) {
    await owner.mutation(api.owner.wishes.add, { listId, wish: idea });
  }
  const { revision: listRevision, wishes } = await list();
  const [share] = (await owner.query(api.owner.shares.forList, { listId })).filter(
    ({ label }) => label === "Class parents",
  );
  await owner.mutation(api.owner.shares.update, {
    shareId: share!.id,
    label: "Class parents",
    ...plainLink,
    listRevision,
    wishes: wishes.map(({ id, revision, options }) => {
      // Of the puzzle, only Mars.
      const shown = options.length > 1 ? [options[1]!] : options;
      const offerIds = shown.flatMap(({ offers }) => offers.map((offer) => offer.id));
      return { wishId: id, revision, optionIds: shown.map((option) => option.id), offerIds };
    }),
  });
  const parent = await openAs(links.class);
  const find = (list: ListView, title: string) =>
    list.wishes.find((other) => other.title === title)!;
  const choose = async (title: string) => {
    const seen = await parent.see();
    if (seen.role !== "guest") throw new Error("Expected a guest view");
    const { id, view, options } = seen.wishes.find((other) => other.title === title)!;
    const result = await t.mutation(internal.guest.reservations.reserve, {
      publicId: links.class.publicId,
      sessionDigest: parent.session,
      wishId: id,
      optionId: options[0]!.id,
      view,
      requestKey: randomSecret(),
    });
    if (result.outcome !== "reserved") throw new Error(`Got ${JSON.stringify(result)}`);
    return result.receipt;
  };
  return { ...context, parent, find, choose };
}

test("guests see what matters about each type of idea", async () => {
  const { parent, find } = await withKinds();
  const seen = await parent.see();
  for (const { kind, title, terms, options } of [JUMPER, GARDEN, TRIP]) {
    const [{ price, offers }] = options as [(typeof options)[number]];
    expect(find(seen, title)).toMatchObject({ kind, terms, options: [{ price }] });
    expect(find(seen, title).options[0]!.offers).toHaveLength(offers.length);
  }
});

test("a link that shows one of several options does not say that there are more", async () => {
  const { links, openAs, parent, choose, find } = await withKinds();
  expect(find(await parent.see(), "One space puzzle")).toMatchObject({ kind: "exact" });
  expect(await choose("One space puzzle")).toMatchObject({ kind: "exact", terms: [] });
  // The recipient is told the same, although their own link shows all options.
  const leo = await openAs(links.leo);
  expect(JSON.stringify([await parent.see(), await leo.see()])).not.toContain("any_one");
});

test("a receipt keeps what the guest agreed to", async () => {
  const { owner, list, parent, find, choose, mine, change, everywhere } = await withKinds();
  const receipt = await choose("A warm jumper");
  expect(receipt).toMatchObject({ kind: "similar", terms: JUMPER.terms, optionLabel: "" });

  const jumper = (await list()).wishes.find(({ kind }) => kind === "similar")!;
  const { id: wishId, revision } = jumper;
  const terms = [{ name: "must" as const, text: "Size 140" }];
  const edited = { ...editable(jumper), terms };
  const links = await everywhere(wishId);
  await owner.mutation(api.owner.wishes.update, { wishId, revision, wish: edited, links });
  expect(find(await parent.see(), "A warm jumper")).toMatchObject({
    terms,
    status: "mine",
    receipt: { terms: JUMPER.terms },
  });
  expect(await mine(parent.session)).toEqual([receipt]);

  const trip = await choose("A trip to the planetarium");
  const arranged = await change(parent.session, trip, "confirm");
  expect(arranged).toMatchObject({ receipt: { kind: "experience", state: "bought" } });
});

test("what does not belong to a type is refused", async () => {
  const { owner, listId, list } = await withOwners();
  const before = await list();
  const must: Term = { name: "must", text: "Size 128" };
  const likes: Term = { name: "likes", text: "Bees" };
  const avoid: Term = { name: "avoid", text: "Gnomes" };
  for (const idea of [
    wish("similar", "No requirements", []),
    wish("similar", "Blank requirements", [{ ...must, text: " " }]),
    wish("similar", "Endless requirements", [{ ...must, text: "a".repeat(501) }]),
    wish("similar", "Twice", [must, must]),
    wish("exact", "Not for this type", [must]),
    wish("experience", "Not for this type", [likes]),
    wish("surprise", "Wrong order", [avoid, likes]),
    wish("surprise", "With a shop", [], { offers: [site("https://example.com/gnome")] }),
    wish("surprise", "With details", [], { label: "Red" }),
    { ...GARDEN, options: [plain, plain] },
  ]) {
    const attempt = owner.mutation(api.owner.wishes.add, { listId, wish: idea });
    await expect(attempt, idea.title).rejects.toMatchObject(refused("invalid"));
  }
  expect(await list()).toEqual(before);
});

test("a copy for next year keeps the type and what matters", async () => {
  const { owner, listId, list } = await withKinds();
  const wishIds = (await list()).wishes.map(({ id }) => id);
  const copy = { listId, draftKey: "next", title: "Next year", occasionDate: null, wishIds };
  const id = await owner.mutation(api.owner.lists.copy, copy);
  const copied = (await owner.query(api.owner.lists.get, { listId: id }))!.wishes;
  expect(copied.map(({ kind, terms }) => ({ kind, terms }))).toEqual([
    { kind: "any_one", terms: [] },
    ...[JUMPER, GARDEN, TRIP].map(({ kind, terms }) => ({ kind, terms })),
  ]);
});

test("a pasted link can be one more shop, but not an alternative to something open", async () => {
  const { owner, listId, list } = await withKinds();
  const text = "Red jumper https://toys.example.org/red-jumper";
  const batchId = await owner.mutation(api.owner.imports.start, { listId, draftKey: "a", text });
  const batch = await owner.query(api.owner.imports.get, { batchId });
  const rowId = batch!.rows[0]!.id;
  const [, jumper, garden] = (await list()).wishes;
  const join = (idea: typeof jumper, optionId: string | null) =>
    owner.mutation(api.owner.imports.join, { rowId, wishId: idea!.id, optionId });
  for (const attempt of [
    join(jumper, null),
    join(garden, null),
    join(garden, garden!.options[0]!.id),
  ]) {
    await expect(attempt).rejects.toMatchObject(refused("invalid"));
  }
  await join(jumper, jumper!.options[0]!.id);
  expect((await list()).wishes[1]).toMatchObject({
    kind: "similar",
    terms: JUMPER.terms,
    options: [{ offers: [{}, { url: "https://toys.example.org/red-jumper" }] }],
  });
});
