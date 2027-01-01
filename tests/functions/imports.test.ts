import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import { plainLink, refused, refusedMore, simpleWish, withOwners } from "./owners.ts";

/** Leo's organiser, with what the pasting screens do. */
async function withImports() {
  const context = await withOwners();
  const { owner, listId, list } = context;

  const paste = (text: string, draftKey = crypto.randomUUID() as string) =>
    owner.mutation(api.owner.imports.start, { listId, draftKey, text });
  const read = async (batchId: string) =>
    (await owner.query(api.owner.imports.get, { batchId }))!;
  const statuses = async (batchId: string) => (await read(batchId)).rows.map(({ status }) => status);
  const rowOf = async (batchId: string, position: number) =>
    (await read(batchId)).rows.find((row) => row.position === position)!;
  const addAll = async (batchId: string) => {
    const rowIds = (await read(batchId)).rows.map(({ id }) => id);
    return owner.mutation(api.owner.imports.add, { batchId, rowIds });
  };
  const ideas = async () => (await list()).wishes.map(({ title }) => title);
  return { ...context, paste, read, statuses, rowOf, addAll, ideas };
}

const shops = (count: number, first = 1) =>
  Array.from({ length: count }, (_, i) => `Idea ${first + i} https://example.com/${first + i}`);

test("every pasted entry is accounted for, and repeating a step adds nothing twice", async () => {
  const { owner, listId, paste, read, statuses, addAll, ideas } = await withImports();
  const text = [
    ...shops(16),
    "Idea 1 again https://example.com/1?utm_source=chat",
    "https://example.com/p/17",
    "http://example.com/18",
    "A football",
    ...shops(14, 21),
  ].join("\n");
  const batchId = await paste(text, "draft-1");
  expect(await paste(text, "draft-1")).toBe(batchId);

  const before = await read(batchId);
  expect(before.rows).toHaveLength(LIMITS.rowsPerBatch);
  expect(before.waiting).toBe(4);
  expect([...before.rows.map((row) => row.text), ...shops(4, 31)]).toEqual(text.split("\n"));
  expect((await statuses(batchId)).slice(15, 21)).toEqual([
    "ready",
    "duplicate",
    "unnamed",
    "bad_link",
    "no_link",
    "ready",
  ]);

  await addAll(batchId);
  await addAll(batchId);
  expect(await ideas()).toHaveLength(1 + 26);
  // The first of the two is on the list now, so the second one still repeats it.
  expect((await statuses(batchId)).slice(15, 21)).toEqual([
    "added",
    "duplicate",
    "unnamed",
    "bad_link",
    "no_link",
    "added",
  ]);
  expect(await owner.query(api.owner.imports.unfinished, { listId })).toEqual([
    { id: batchId, waiting: 4 + 4 },
  ]);

  const next = await owner.mutation(api.owner.imports.startNext, { batchId });
  expect(await owner.mutation(api.owner.imports.startNext, { batchId })).toBe(next);
  expect((await read(next)).rows.map((row) => row.text)).toEqual(shops(4, 31));
  expect((await read(batchId)).waiting).toBe(0);
});

test("a batch is finished once everything in it is decided", async () => {
  const { owner, listId, paste, rowOf, addAll, statuses } = await withImports();
  const batchId = await paste("Moon lamp https://example.com/lamp\nA football");
  const unfinished = () => owner.query(api.owner.imports.unfinished, { listId });
  await addAll(batchId);
  const { id: rowId } = await rowOf(batchId, 2);
  await owner.mutation(api.owner.imports.skip, { rowId, skipped: true });
  expect(await statuses(batchId)).toEqual(["added", "skipped"]);
  expect(await unfinished()).toEqual([]);
  await owner.mutation(api.owner.imports.skip, { rowId, skipped: false });
  expect(await unfinished()).toEqual([{ id: batchId, waiting: 1 }]);
  await owner.mutation(api.owner.imports.accept, { rowId });
  await addAll(batchId);
  expect(await unfinished()).toEqual([]);
});

test("rows can be corrected, and a different link is looked at again", async () => {
  const { owner, paste, rowOf, addAll, list } = await withImports();
  const batchId = await paste("http://example.com/lamp");
  const { id: rowId } = await rowOf(batchId, 1);
  const price = { amountMinor: 1999, currency: "EUR" as const };
  const edit = (row: { title: string; url: string; price: typeof price | null }) =>
    owner.mutation(api.owner.imports.edit, { rowId, row });

  await expect(edit({ title: "Lamp", url: "http://x", price })).rejects.toMatchObject(
    refused("invalid"),
  );
  // The puzzle on Leo's list already has this link.
  const moon = "https://www.example.com/puzzles/moon?colour=blue";
  await edit({ title: "Lamp", url: `${moon}&utm_source=chat`, price });
  expect(await rowOf(batchId, 1)).toMatchObject({
    url: moon,
    status: "duplicate",
    match: { sameLink: true, idea: { title: "One space puzzle" } },
  });
  await owner.mutation(api.owner.imports.accept, { rowId });
  await edit({ title: "Moon lamp", url: moon, price });
  expect(await rowOf(batchId, 1)).toMatchObject({ status: "ready" });
  await edit({ title: "Moon lamp", url: "https://toys.example.org/moon", price });
  expect(await rowOf(batchId, 1)).toMatchObject({ status: "duplicate" });
  await edit({ title: "Moon lamp", url: "", price });
  expect(await rowOf(batchId, 1)).toMatchObject({ status: "ready" });

  await addAll(batchId);
  expect((await list()).wishes[1]).toMatchObject({
    kind: "exact",
    title: "Moon lamp",
    options: [{ label: "", price, offers: [] }],
  });
  // Too late to change it here. The idea itself is what counts now.
  await edit({ title: "Something else", url: "", price: null });
  expect(await rowOf(batchId, 1)).toMatchObject({ title: "Moon lamp", status: "added" });
});

test("a second shop and a different product are kept apart", async () => {
  const { owner, paste, rowOf, addAll, list } = await withImports();
  const batchId = await paste(
    [
      "Jumper size 128 https://example.com/jumper?size=128",
      "Jumper size 128 https://toys.example.org/jumper-128",
      "Jumper size 140 https://example.com/jumper?size=140",
    ].join("\n"),
  );
  await addAll(batchId);
  const jumper = async () => (await list()).wishes.find(({ title }) => title === "Jumper size 128")!;
  const { id: wishId, options } = await jumper();
  const second = await rowOf(batchId, 2);
  expect(second).toMatchObject({ status: "duplicate", match: { sameLink: false } });
  const join = (rowId: string, optionId: string | null) =>
    owner.mutation(api.owner.imports.join, { rowId, wishId, optionId });

  await join(second.id, options[0]!.id);
  await join(second.id, options[0]!.id);
  expect(await jumper()).toMatchObject({
    kind: "exact",
    revision: 2,
    options: [
      {
        offers: [
          { url: "https://example.com/jumper?size=128" },
          { url: "https://toys.example.org/jumper-128" },
        ],
      },
    ],
  });

  // The other size was added on its own. As an alternative, it becomes an option with its own shop.
  const more = await paste("Jumper size 140 https://example.com/jumper?size=140");
  const other = await rowOf(more, 1);
  expect(other).toMatchObject({ status: "duplicate", match: { sameLink: true } });
  await join(other.id, null);
  expect(await jumper()).toMatchObject({
    kind: "any_one",
    revision: 3,
    options: [
      { label: "Jumper size 128", offers: [{}, {}] },
      { label: "Jumper size 140", offers: [{ url: "https://example.com/jumper?size=140" }] },
    ],
  });
});

test("nothing pasted reaches guests before the organiser adds it to their link", async () => {
  const { t, listId, owner, links, openAs, paste, rowOf, addAll, puzzle } = await withImports();
  const parent = await openAs(links.class);
  const before = await parent.see();
  const batchId = await paste(
    "Moon https://shop.example.com/moon\nSaturn https://example.com/saturn\nA lamp https://example.com/lamp",
  );
  const { id: wishId, options } = await puzzle();
  const { id: moon } = await rowOf(batchId, 1);
  const { id: saturn } = await rowOf(batchId, 2);
  await owner.mutation(api.owner.imports.join, { rowId: moon, wishId, optionId: options[0]!.id });
  await owner.mutation(api.owner.imports.join, { rowId: saturn, wishId, optionId: null });
  await addAll(batchId);
  expect((await puzzle()).options.map(({ offers }) => offers.length)).toEqual([3, 0, 1, 1]);
  // Not even a sign that something changed.
  expect(await parent.see()).toEqual(before);

  // Whoever wants a link to follow the list wants to see it there.
  const [link] = (await owner.query(api.owner.shares.forList, { listId })).filter(
    ({ label }) => label === "Class parents",
  );
  await t.run((ctx) => ctx.db.patch("shares", link!.id, { follows: true }));
  const next = await paste("Venus https://example.com/venus");
  const { id: venus } = await rowOf(next, 1);
  await owner.mutation(api.owner.imports.join, { rowId: venus, wishId, optionId: null });
  const { options: seen } = (await parent.see()).wishes[0]!;
  expect(seen.map(({ label }) => label)).toEqual(["Moon", "Mars", "Venus"]);
});

test("what an idea cannot take is refused and changes nothing", async () => {
  const { owner, listId, paste, rowOf, puzzle, list, approveFootball } = await withFootball();
  const batchId = await paste("Mars https://example.com/mars\nhttps://127.0.0.1/moon\nMoon lamp");
  const mars = await rowOf(batchId, 1);
  const football = async () => (await list()).wishes[1]!;
  const before = await list();
  const { id: wishId, options } = await puzzle();
  const join = (rowId: string, target: string, optionId: string | null) => () =>
    owner.mutation(api.owner.imports.join, { rowId, wishId: target, optionId });

  const { id: badLink } = await rowOf(batchId, 2);
  const { id: noLink } = await rowOf(batchId, 3);
  for (const attempt of [
    join(badLink, wishId, options[0]!.id),
    join(noLink, wishId, options[0]!.id),
    join(badLink, wishId, null),
  ]) {
    await expect(attempt).rejects.toMatchObject(refused("invalid"));
  }
  const elsewhere = join(mars.id, wishId, (await football()).options[0]!.id);
  await expect(elsewhere).rejects.toMatchObject(refused("not_found"));

  const lei = { amountMinor: 5000, currency: "RON" as const };
  const { title, url } = mars;
  await owner.mutation(api.owner.imports.edit, {
    rowId: mars.id,
    row: { title, url, price: lei },
  });
  const inLei = join(mars.id, wishId, options[1]!.id);
  await expect(inLei).rejects.toMatchObject(refused("other_currency"));
  expect(await list()).toEqual(before);

  // Whoever has "exactly this" keeps it, and has then chosen one of several.
  await approveFootball();
  await owner.mutation(api.owner.imports.edit, { rowId: mars.id, row: { title, url, price: null } });
  await join(mars.id, (await football()).id, null)();
  expect(await football()).toMatchObject({ kind: "any_one", options: [{}, { label: title }] });
  await expect(paste("  \n ")).rejects.toMatchObject(refused("invalid"));
  await expect(paste("a".repeat(100_001))).rejects.toMatchObject(refused("invalid"));
  expect(await owner.query(api.owner.imports.unfinished, { listId })).toHaveLength(1);
});

async function withFootball() {
  const context = await withImports();
  const { owner, listId, list } = context;
  await owner.mutation(api.owner.wishes.add, {
    listId,
    wish: simpleWish("A football"),
  });
  /** Puts the football on a link of its own. */
  const approveFootball = async () => {
    const { revision: listRevision, wishes } = await list();
    const { id: wishId, revision, options } = wishes[1]!;
    await owner.action(api.owner.shares.publish, {
      listId,
      draftKey: "football",
      role: "guest",
      label: "Team",
      ...plainLink,
      listRevision,
      wishes: [{ wishId, revision, optionIds: [options[0]!.id], offerIds: [] }],
    });
  };
  return { ...context, approveFootball };
}

test("a full list takes no part of a batch", async () => {
  const { owner, listId, paste, addAll, ideas, statuses } = await withImports();
  const batchId = await paste(shops(3).join("\n"));
  for (let i = 1; i < LIMITS.wishesPerList - 2; i++) {
    await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish(`Full ${i}`) });
  }
  await expect(addAll(batchId)).rejects.toMatchObject(refusedMore("wishesPerList"));
  expect(await ideas()).toHaveLength(LIMITS.wishesPerList - 2);
  expect(await statuses(batchId)).toEqual(["ready", "ready", "ready"]);
});

test("nobody else can see or change what was pasted", async () => {
  const { t, stranger, listId, paste, rowOf, puzzle } = await withImports();
  const batchId = await paste("A lamp https://example.com/lamp");
  const before = await rowOf(batchId, 1);
  const { id: rowId } = before;
  const { id: wishId } = await puzzle();
  expect(await stranger.query(api.owner.imports.get, { batchId })).toBeNull();
  expect(await stranger.query(api.owner.imports.unfinished, { listId })).toEqual([]);
  const row = { title: "Mine", url: "", price: null };
  const attempts = [
    () => stranger.mutation(api.owner.imports.start, { listId, draftKey: "x", text: "A lamp" }),
    () => stranger.mutation(api.owner.imports.startNext, { batchId }),
    () => stranger.mutation(api.owner.imports.add, { batchId, rowIds: [rowId] }),
    () => stranger.mutation(api.owner.imports.join, { rowId, wishId, optionId: null }),
    () => stranger.mutation(api.owner.imports.edit, { rowId, row }),
    () => stranger.mutation(api.owner.imports.accept, { rowId }),
    () => stranger.mutation(api.owner.imports.skip, { rowId, skipped: true }),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toMatchObject(refused("not_found"));
  await expect(t.query(api.owner.imports.get, { batchId })).rejects.toThrow("Not signed in");
  expect(await rowOf(batchId, 1)).toEqual(before);
});
