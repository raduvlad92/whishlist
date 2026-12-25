import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { LIMITS, type Refusal } from "../../shared/wishes.ts";
import type { Link } from "../fixtures/leo.ts";
import { setup } from "./setup.ts";

type OwnList = NonNullable<FunctionReturnType<typeof api.owner.lists.get>>;
type OwnWish = OwnList["wishes"][number];
type ListFields = FunctionArgs<typeof api.owner.lists.create>["list"];
type WishFields = FunctionArgs<typeof api.owner.wishes.update>["wish"];

const refused = (code: Refusal) => ({ data: { code } });
const party: ListFields = {
  title: "Party",
  profileName: "Leo",
  currency: "EUR",
  occasionDate: null,
};

/** Leo's list, its organiser, and a second organiser who has nothing to do with it. */
async function withOwners() {
  const context = await setup();
  const { t, listId } = context;
  const owner = t.withIdentity({ tokenIdentifier: "owner" });
  const stranger = t.withIdentity({ tokenIdentifier: "stranger" });
  await stranger.mutation(api.owner.account.ensure, {});

  const list = async () => (await owner.query(api.owner.lists.get, { listId }))!;
  const puzzle = async () => (await list()).wishes[0]!;
  /** Saves the puzzle the way the form does: everything as it is, except for what changed. */
  const editPuzzle = async (change: (wish: OwnWish) => Partial<WishFields>) => {
    const wish = await puzzle();
    const { id: wishId, revision, kind, title, note, options } = wish;
    const edited = { kind, title, note, options, ...change(wish) };
    return owner.mutation(api.owner.wishes.update, { wishId, revision, wish: edited });
  };
  const withdrawPuzzle = async () => {
    const { id: wishId, revision } = await puzzle();
    return owner.mutation(api.owner.wishes.withdraw, { wishId, revision });
  };
  const openAs = async (link: Link) => {
    const session = (await context.exchange(link))!;
    return { session, see: async () => (await context.view(link, session))! };
  };
  return { ...context, owner, stranger, list, puzzle, editPuzzle, withdrawPuzzle, openAs };
}

const labels = (view: { wishes: { options?: { label: string }[] }[] }) =>
  view.wishes[0]?.options?.map(({ label }) => label);

test("someone else's list looks like one that does not exist", async () => {
  const { t, stranger, listId, puzzle } = await withOwners();
  const { id: wishId, revision, kind, title, note, options } = await puzzle();
  const wish = { kind, title, note, options };

  expect(await stranger.query(api.owner.lists.get, { listId })).toBeNull();
  expect(await stranger.query(api.owner.lists.get, { listId: "nonsense" })).toBeNull();
  expect(await stranger.query(api.owner.lists.mine, {})).toEqual([]);
  const attempts = [
    stranger.mutation(api.owner.lists.update, { listId, revision: 1, list: party }),
    stranger.mutation(api.owner.wishes.add, { listId, wish }),
    stranger.mutation(api.owner.wishes.update, { wishId, revision, wish }),
    stranger.mutation(api.owner.wishes.withdraw, { wishId, revision }),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toMatchObject(refused("not_found"));
  await expect(t.query(api.owner.lists.get, { listId })).rejects.toThrow("Not signed in");
  expect(await puzzle()).toMatchObject({ title: "One space puzzle", revision });
});

test("saving the same draft again returns the list it already became", async () => {
  const { owner, stranger } = await withOwners();
  const draft = { draftKey: "draft-1", list: party, wishes: ["A football", " A book "] };
  const first = await owner.mutation(api.owner.lists.create, draft);
  expect(await owner.mutation(api.owner.lists.create, draft)).toBe(first);
  expect(await owner.query(api.owner.lists.mine, {})).toHaveLength(2);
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
    owner.mutation(api.owner.wishes.add, {
      listId,
      wish: {
        kind: "exact",
        title: "Free",
        note: null,
        options: [{ id: null, label: "", price: { amountMinor: -100, currency: "EUR" } }],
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
  await expect(create("One more")).rejects.toMatchObject(refused("limit"));
  for (let i = LIMITS.profiles; i < LIMITS.lists; i++) await create("Child 0");
  await expect(create("Child 0")).rejects.toMatchObject(refused("limit"));
});

test("an edit based on an older version is refused and changes nothing", async () => {
  const { owner, listId, list, puzzle } = await withOwners();
  const { id: wishId, revision, kind, title, note, options } = await puzzle();
  const save = (name: string) =>
    owner.mutation(api.owner.wishes.update, {
      wishId,
      revision,
      wish: { kind, title: name, note, options },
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

test("the type of an idea is fixed once it has been shared", async () => {
  const { owner, listId, list, editPuzzle } = await withOwners();
  const asExact = ({ options }: OwnWish) => ({ kind: "exact" as const, options: [options[0]!] });
  expect((await list()).wishes[0]).toMatchObject({ kindLocked: true });
  await expect(editPuzzle(asExact)).rejects.toMatchObject(refused("kind_locked"));

  const option = { id: null, label: "Red", price: null };
  const wish = { kind: "exact" as const, title: "A football", note: null, options: [option] };
  const wishId = await owner.mutation(api.owner.wishes.add, { listId, wish });
  expect((await list()).wishes[1]).toMatchObject({ kindLocked: false });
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
      { id: null, label: "Saturn", price: null },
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
    return { answers, updated };
  };
  const chosen = await organise(true);
  expect(chosen).toEqual(await organise(false));
  for (const table of ["wishSlots", "commitments", "receiptGrants"]) {
    expect(chosen.updated).not.toContain(table);
  }
});
