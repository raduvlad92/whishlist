import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import { editable, party, plainLink, refused, refusedMore, simpleWish, withOwners } from "./owners.ts";
import { withoutList } from "./setup.ts";

const { lists, wishes, shares, imports } = api.owner;

async function withLifecycle() {
  const context = await withOwners();
  const { owner, listId, list } = context;
  return {
    ...context,
    gifts: context.mine,
    mine: () => owner.query(lists.mine, {}),
    archived: () => owner.query(lists.archived, {}),
    archive: (archived: boolean) => owner.mutation(lists.setArchived, { listId, archived }),
    copy: async (wishIds?: string[], draftKey = "next-year") =>
      owner.mutation(lists.copy, {
        listId,
        draftKey,
        title: "Leo turns nine",
        occasionDate: "2028-03-14",
        wishIds: wishIds ?? (await list()).wishes.map(({ id }) => id),
      }),
    open: async (id: string) => (await owner.query(lists.get, { listId: id }))!,
  };
}

test("a closed list can be read, but nothing about it can be changed", async () => {
  const context = await withLifecycle();
  const { t, owner, listId, puzzle, list, closeList, mine } = context;
  const { id: wishId, revision, ...rest } = await puzzle();
  const wish = editable(rest);
  const links = await owner.query(shares.forList, { listId });
  const before = await list();
  await closeList();

  const after = await list();
  expect(after).toMatchObject({ state: "closed", closedAt: expect.any(Number) });
  expect(after.wishes.map(({ title }) => title)).toEqual(before.wishes.map(({ title }) => title));
  expect((await mine()).lists).toMatchObject([{ id: listId, state: "closed", hasLinks: false }]);
  expect(await owner.query(shares.forList, { listId })).toEqual([]);
  // Nothing is left that could rebuild an old link.
  expect(await t.run((ctx) => ctx.db.query("shareSecrets").collect())).toEqual([]);

  const shareId = links[0]!.id;
  const approval = { label: "Class", ...plainLink, listRevision: after.revision, wishes: [] };
  const attempts = [
    () => owner.mutation(lists.update, { listId, revision: after.revision, list: party }),
    () => owner.mutation(wishes.add, { listId, wish }),
    () => owner.mutation(wishes.update, { wishId, revision, wish }),
    () => owner.mutation(wishes.move, { wishId, before: null }),
    () => owner.mutation(wishes.withdraw, { wishId, revision }),
    () => owner.mutation(imports.start, { listId, draftKey: "paste", text: "https://example.com/a" }),
    () => owner.mutation(shares.update, { shareId, ...approval }),
    () => owner.action(shares.publish, { listId, draftKey: "link", role: "guest", ...approval }),
    () => owner.action(shares.reveal, { shareId }),
    () => owner.action(shares.rotate, { shareId, version: 1 }),
  ];
  for (const attempt of attempts) {
    await expect(attempt()).rejects.toMatchObject(refused("not_found"));
  }
  expect(await list()).toEqual(after);
});

test("closing looks the same whether or not a gift was chosen", async () => {
  const seen = await Promise.all(
    [false, true].map(async (isChosen) => {
      const { links, exchange, reserve, closeList, tablesUpdatedBy, list } = await withLifecycle();
      const parent = (await exchange(links.class))!;
      if (isChosen) await reserve(links.class, parent, "Mars");
      const tables = await tablesUpdatedBy(async () => expect(await closeList()).toBeNull());
      const { state, wishes: ideas, revision } = await list();
      return { tables, state, revision, titles: ideas.map(({ title }) => title) };
    }),
  );
  expect(seen[0]).toEqual(seen[1]);
});

test("the archive takes closed lists only, and gives them back closed", async () => {
  const { listId, archive, archived, mine, closeList, list, owner } = await withLifecycle();
  await expect(archive(true)).rejects.toMatchObject(refused("invalid"));
  await closeList();
  const { closedAt } = await list();
  await archive(true);
  expect(await mine()).toEqual({ lists: [], hasArchive: true });
  expect(await archived()).toMatchObject([{ id: listId, state: "archived", closedAt }]);
  // An archived list cannot come back to life by closing it.
  await owner.mutation(lists.close, { listId, archive: false });
  expect(await list()).toMatchObject({ state: "archived", closedAt });
  await archive(false);
  expect(await archived()).toEqual([]);
  expect((await mine()).lists).toMatchObject([{ id: listId, state: "closed", closedAt }]);
});

test("a list can be closed and archived in one step", async () => {
  const { owner, listId, links, exchange, archived } = await withLifecycle();
  await owner.mutation(lists.close, { listId, archive: true });
  expect(await exchange(links.class)).toBeNull();
  expect(await archived()).toMatchObject([{ id: listId, closedAt: expect.any(Number) }]);
});

test("next year's list has the ideas, and nothing of what guests did", async () => {
  const context = await withLifecycle();
  const { t, owner, listId, links, list, puzzle, open, copy, closeList, archive } = context;
  const { exchange, reserve, view, gifts } = context;
  await owner.mutation(wishes.add, { listId, wish: simpleWish("Ball") });
  const kite = await owner.mutation(wishes.add, { listId, wish: simpleWish("Kite") });
  await owner.mutation(wishes.withdraw, { wishId: kite, revision: 1 });
  const parent = (await exchange(links.class))!;
  const reserved = await reserve(links.class, parent, "Mars");
  await closeList();
  await archive(true);

  const source = await list();
  const id = await copy();
  const next = await open(id);
  expect(next).toMatchObject({
    title: "Leo turns nine",
    profileName: "Leo",
    currency: "EUR",
    occasionDate: "2028-03-14",
    state: "draft",
    closedAt: null,
  });
  expect(next.wishes.map(({ title }) => title)).toEqual(["One space puzzle", "Ball"]);
  expect(next.wishes.every(({ kindLocked }) => !kindLocked)).toBe(true);

  // The same words and prices, under names of their own.
  const content = (wish: (typeof next.wishes)[number]) => ({
    ...editable(wish),
    options: wish.options.map(({ label, price, offers }) => ({
      label,
      price,
      offers: offers.map(({ url, price: there }) => ({ url, price: there })),
    })),
  });
  expect(next.wishes.map(content)).toEqual(source.wishes.map(content));
  const names = ({ wishes: ideas }: typeof next) =>
    ideas.flatMap(({ id: wishId, options }) => [
      wishId,
      ...options.flatMap((option) => [option.id, ...option.offers.map((offer) => offer.id)]),
    ]);
  const old = new Set<string>(names(source));
  expect(names(next).filter((name) => old.has(name))).toEqual([]);

  await t.run(async (ctx) => {
    for (const { id: wishId } of next.wishes) {
      const slots = await ctx.db.query("wishSlots").collect();
      expect(slots.filter((slot) => slot.wishId === wishId)).toMatchObject([
        { commitmentId: null },
      ]);
    }
    expect(await ctx.db.query("commitments").collect()).toHaveLength(1);
    const all = await ctx.db.query("shares").collect();
    expect(all.filter((share) => (share.listId as string) === id)).toEqual([]);
  });

  // Last year's guests keep their receipt and get nothing else.
  expect(await view(links.class, parent)).toBeNull();
  expect(await gifts(parent)).toEqual([{ ...withoutList(reserved), readOnly: true }]);
  expect((await list()).state).toBe("archived");
  expect((await puzzle()).title).toBe("One space puzzle");
});

test("a copy takes only the selected ideas, and is made once", async () => {
  const { owner, listId, copy, open, mine, stranger } = await withLifecycle();
  const ball = await owner.mutation(wishes.add, { listId, wish: simpleWish("Ball") });
  const id = await copy([ball, "nonsense"]);
  expect((await open(id)).wishes.map(({ title }) => title)).toEqual(["Ball"]);
  expect(await copy([])).toBe(id);
  expect((await mine()).lists).toHaveLength(2);
  expect((await open(await copy([], "empty"))).wishes).toEqual([]);

  // Ideas can only come from the list that is being copied.
  const other = await stranger.mutation(lists.create, { draftKey: "a", list: party, wishes: [] });
  const stolen = await stranger.mutation(lists.copy, {
    listId: other,
    draftKey: "b",
    title: "Stolen",
    occasionDate: null,
    wishIds: [ball],
  });
  expect((await stranger.query(lists.get, { listId: stolen }))?.wishes).toEqual([]);
});

test("closed lists make room for new ones, up to a limit for all together", async () => {
  const { t, owner, copy, closeList, listId } = await withLifecycle();
  for (let i = 1; i < LIMITS.lists; i++) await copy([], `copy-${i}`);
  await expect(copy([], "too many")).rejects.toMatchObject(refusedMore("lists"));
  await closeList();
  await copy([], "one more");
  await expect(copy([], "too many")).rejects.toMatchObject(refusedMore("lists"));

  await t.run(async (ctx) => {
    const id = ctx.db.normalizeId("lists", listId)!;
    const { _id, _creationTime, ...row } = (await ctx.db.get("lists", id))!;
    const existing = await ctx.db.query("lists").collect();
    for (const { _id: old } of existing) await ctx.db.patch("lists", old, { state: "closed" });
    for (let i = existing.length; i < LIMITS.allLists; i++) {
      await ctx.db.insert("lists", { ...row, draftKey: `old-${i}` });
    }
  });
  await expect(copy([], "too many")).rejects.toMatchObject(refusedMore("allLists"));
  const create = { draftKey: "new", list: party, wishes: [] };
  await expect(owner.mutation(lists.create, create)).rejects.toMatchObject(refusedMore("allLists"));
});
