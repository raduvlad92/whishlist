import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import {
  editable,
  type ListFields,
  type OwnWish,
  party,
  plain,
  refused, refusedMore,
  simpleWish,
  withOwners,
} from "./owners.ts";

const labels = (view: { wishes: { options?: { label: string }[] }[] }) =>
  view.wishes[0]?.options?.map(({ label }) => label);

test("someone else's list looks like one that does not exist", async () => {
  const { t, stranger, listId, puzzle } = await withOwners();
  const { id: wishId, revision, ...rest } = await puzzle();
  const wish = editable(rest);
  const copying = { draftKey: "copy", title: "Mine now", occasionDate: null, wishIds: [wishId] };

  expect(await stranger.query(api.owner.lists.get, { listId })).toBeNull();
  expect(await stranger.query(api.owner.lists.get, { listId: "nonsense" })).toBeNull();
  const nothing = { lists: [], hasArchive: false };
  expect(await stranger.query(api.owner.lists.mine, {})).toEqual(nothing);
  const attempts = [
    () => stranger.mutation(api.owner.lists.update, { listId, revision: 1, list: party }),
    () => stranger.mutation(api.owner.lists.close, { listId, archive: true }),
    () => stranger.mutation(api.owner.lists.setArchived, { listId, archived: true }),
    () => stranger.mutation(api.owner.lists.copy, { listId, ...copying }),
    () => stranger.mutation(api.owner.wishes.add, { listId, wish }),
    () => stranger.mutation(api.owner.wishes.update, { wishId, revision, wish }),
    () => stranger.mutation(api.owner.wishes.move, { wishId, before: null }),
    () => stranger.mutation(api.owner.wishes.withdraw, { wishId, revision }),
  ];
  for (const attempt of attempts) {
    await expect(attempt()).rejects.toMatchObject(refused("not_found"));
  }
  await expect(t.query(api.owner.lists.get, { listId })).rejects.toThrow("Not signed in");
  expect(await puzzle()).toMatchObject({ title: "One space puzzle", revision });
});

test("saving the same draft again returns the list it already became", async () => {
  const { owner, stranger } = await withOwners();
  const draft = { draftKey: "draft-1", list: party, wishes: ["A football", " A book "] };
  const first = await owner.mutation(api.owner.lists.create, draft);
  expect(await owner.mutation(api.owner.lists.create, draft)).toBe(first);
  expect((await owner.query(api.owner.lists.mine, {})).lists).toHaveLength(2);
  const saved = await owner.query(api.owner.lists.get, { listId: first });
  expect(saved).toMatchObject({ title: "Party", profileName: "Leo", state: "draft" });
  expect(saved?.wishes.map(({ title }) => title)).toEqual(["A football", "A book"]);

  // A key only means something within one account.
  expect(await stranger.mutation(api.owner.lists.create, draft)).not.toBe(first);
});

test("input that the form would reject is also rejected here", async () => {
  const { owner, listId, editPuzzle } = await withOwners();
  const create = (list: Partial<ListFields>, wishes: string[] = []) =>
    owner.mutation(api.owner.lists.create, {
      draftKey: crypto.randomUUID(),
      list: { ...party, ...list },
      wishes,
    });
  const attempts = [
    create({ title: "  " }),
    create({ profileName: "x".repeat(61) }),
    create({ occasionDate: "2027-02-30" }),
    create({}, [""]),
    editPuzzle(({ options }) => ({ options: options.slice(0, 1) })),
    editPuzzle(({ options }) => ({ options: options.map((option) => ({ ...option, label: "" })) })),
    editPuzzle(() => ({ tags: ["LEGO", "lego"] })),
    editPuzzle(() => ({ tags: ["x".repeat(LIMITS.tagLength + 1)] })),
    editPuzzle(() => ({
      tags: Array.from({ length: LIMITS.tagsPerWish + 1 }, (_, i) => `Tag ${i}`),
    })),
    owner.mutation(api.owner.wishes.add, {
      listId,
      wish: {
        ...simpleWish("Free"),
        options: [{ ...plain, price: { amountMinor: -100, currency: "EUR" } }],
      },
    }),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toMatchObject(refused("invalid"));
});

test("an account cannot grow past the pilot limits", async () => {
  const { stranger } = await withOwners();
  const create = (profileName: string) =>
    stranger.mutation(api.owner.lists.create, {
      draftKey: crypto.randomUUID(),
      list: { ...party, profileName },
      wishes: [],
    });
  for (let i = 0; i < LIMITS.profiles; i++) await create(`Child ${i}`);
  await expect(create("One more")).rejects.toMatchObject(refusedMore("profiles"));
  for (let i = LIMITS.profiles; i < LIMITS.lists; i++) await create("Child 0");
  await expect(create("Child 0")).rejects.toMatchObject(refusedMore("lists"));
});

test("an edit based on an older version is refused and changes nothing", async () => {
  const { owner, listId, list, puzzle, everywhere } = await withOwners();
  const wish = await puzzle();
  const { id: wishId, revision, title, options } = wish;
  const links = await everywhere(wishId);
  const save = (name: string) =>
    owner.mutation(api.owner.wishes.update, {
      wishId,
      revision,
      wish: { ...editable(wish), title: name },
      links,
    });
  await save("First tab");
  await expect(save("Second tab")).rejects.toMatchObject(refused("conflict"));
  expect(await puzzle()).toMatchObject({ title: "First tab", revision: revision + 1 });
  expect((await puzzle()).options.map(({ id }) => id)).toEqual(options.map(({ id }) => id));

  const rename = (name: string) =>
    owner.mutation(api.owner.lists.update, {
      listId,
      revision: 1,
      list: { ...party, title: name },
    });
  await rename("First tab");
  await expect(rename("Second tab")).rejects.toMatchObject(refused("conflict"));
  expect(await list()).toMatchObject({ title: "First tab", revision: 2 });
  expect(title).toBe("One space puzzle");
});

test("the type of an idea can change, and whoever has it keeps what they chose", async () => {
  const { owner, listId, list, editPuzzle, links, exchange, reserve, view } = await withOwners();
  const maria = (await exchange(links.class))!;
  const grandma = (await exchange(links.family))!;
  await reserve(links.class, maria, "Moon");
  const asExact = ({ options }: OwnWish) => ({ kind: "exact" as const, options: [options[1]!] });
  const [{ id }] = (await list()).wishes as [OwnWish];
  expect((await list()).wishes[0]).toMatchObject({ wasShared: true });
  await editPuzzle(asExact);
  expect((await list()).wishes[0]).toMatchObject({ id, kind: "exact", options: [{ label: "Mars" }] });
  expect((await view(links.class, maria))!.wishes[0]).toMatchObject({
    status: "mine",
    receipt: { optionLabel: "Moon" },
  });
  expect((await view(links.family, grandma))!.wishes[0]).toMatchObject({ status: "covered" });

  const option = { ...plain, label: "Red" };
  const wish = { ...simpleWish("A football"), options: [option] };
  const wishId = await owner.mutation(api.owner.wishes.add, { listId, wish });
  expect((await list()).wishes[1]).toMatchObject({ wasShared: false });
  const options = [option, { ...option, label: "Blue" }];
  const either = { ...wish, kind: "any_one" as const, options };
  await owner.mutation(api.owner.wishes.update, { wishId, revision: 1, wish: either });
  expect((await list()).wishes[1]).toMatchObject({ kind: "any_one", revision: 2 });
});

test("edits reach the links, but a new option stays private", async () => {
  const { links, editPuzzle, openAs, reserve } = await withOwners();
  const parent = await openAs(links.class);
  const grandma = await openAs(links.family);
  const before = await parent.see();
  const seen = before.role === "guest" ? before.wishes[0]!.view : "";

  await editPuzzle(({ options: [moon, mars, galaxy] }) => ({
    options: [
      { ...mars!, label: "Mars, 500 pieces" },
      galaxy!,
      { ...plain, label: "Saturn" },
      moon!,
    ],
  }));
  expect(labels(await parent.see())).toEqual(["Mars, 500 pieces", "Moon"]);
  expect(labels(await grandma.see())).toEqual(["Mars, 500 pieces", "Galaxy", "Moon"]);
  // Whoever still has the old page open has to look again before choosing.
  const late = await reserve(links.class, parent.session, "Mars", { view: seen });
  expect(late).toMatchObject({ outcome: "conflict", code: "changed" });

  await editPuzzle(({ options }) => ({ options: options.filter(({ label }) => label !== "Moon") }));
  expect(labels(await parent.see())).toEqual(["Mars, 500 pieces"]);
});

test("a removed idea leaves every link, and whoever chose it is told", async () => {
  const { links, mine, reserve, withdrawPuzzle, openAs, list, t, wishId } = await withOwners();
  const parent = await openAs(links.class);
  const grandma = await openAs(links.family);
  await reserve(links.class, parent.session, "Mars");
  await withdrawPuzzle();

  expect((await list()).wishes).toEqual([]);
  const withdrawn = { optionLabel: "Mars", state: "reserved", withdrawn: true };
  expect(await parent.see()).toMatchObject({ wishes: [], unlistedGifts: [withdrawn] });
  expect(await mine(parent.session)).toMatchObject([withdrawn]);
  expect(await grandma.see()).toMatchObject({ wishes: [], unlistedGifts: [] });
  // Nothing about the reservation was lost.
  const commitments = await t.run((ctx) =>
    ctx.db
      .query("commitments")
      .withIndex("by_wish", (q) => q.eq("wishId", wishId))
      .collect(),
  );
  expect(commitments).toMatchObject([{ state: "reserved" }]);
});

/**
 * Random IDs differ between two lists anyway. What matters is where the same one appears again. The
 * lists were also made one after the other, so their dates are left out.
 */
function withNumberedIds(answers: unknown): unknown {
  const seen: string[] = [];
  const uuid = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
  const undated = JSON.stringify(answers, (key, value) => (key === "addedAt" ? null : value));
  const numbered = undated.replace(uuid, (id) => {
    if (!seen.includes(id)) seen.push(id);
    return `random-${seen.indexOf(id)}`;
  });
  return JSON.parse(numbered);
}

test("nothing the organiser sees or does differs once a gift is chosen", async () => {
  /** Everything the organiser gets back from the same steps. */
  const organise = async (chosen: boolean) => {
    const { links, list, editPuzzle, withdrawPuzzle, openAs, reserve, tablesUpdatedBy } =
      await withOwners();
    const parent = await openAs(links.class);
    if (chosen) await reserve(links.class, parent.session, "Mars");
    const answers: unknown[] = [await list()];
    const updated = await tablesUpdatedBy(async () => {
      answers.push(await editPuzzle(() => ({ note: "Ages 7 and up" })), await list());
      answers.push(await withdrawPuzzle(), await list());
    });
    return { answers: withNumberedIds(answers), updated };
  };
  const chosen = await organise(true);
  expect(chosen).toEqual(await organise(false));
  for (const table of ["wishSlots", "commitments", "receiptGrants"]) {
    expect(chosen.updated).not.toContain(table);
  }
});
