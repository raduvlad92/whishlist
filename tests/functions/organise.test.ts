import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { plainLink, refused, simpleWish, withOwners } from "./owners.ts";

/** Leo's puzzle followed by three simple ideas. The first and last of those are on a link. */
async function withIdeas() {
  const context = await withOwners();
  const { owner, listId, list } = context;
  const ids: Record<string, string> = { puzzle: (await list()).wishes[0]!.id };
  for (const title of ["Ball", "Kite", "Lamp"]) {
    ids[title] = await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish(title) });
  }
  const { revision: listRevision, wishes } = await list();
  const shown = wishes.filter(({ title }) => title === "Ball" || title === "Lamp");
  const shareId = await owner.action(api.owner.shares.publish, {
    listId,
    draftKey: "team",
    role: "guest",
    label: "Team",
    ...plainLink,
    listRevision,
    wishes: shown.map(({ id: wishId, revision, options }) => {
      return { wishId, revision, optionIds: [options[0]!.id], offerIds: [] };
    }),
  });
  const { publicId, secret } = await owner.action(api.owner.shares.reveal, { shareId });
  const team = await context.openAs({ publicId, secret: secret! });

  const move = (title: string, before: string | null) =>
    owner.mutation(api.owner.wishes.move, {
      wishId: ids[title]!,
      before: before && ids[before]!,
    });
  const titles = async () => (await list()).wishes.map(({ title }) => title);
  return { ...context, ids, move, titles, team };
}

test("ideas keep the place they were moved to", async () => {
  const { owner, listId, move, titles, ids, list } = await withIdeas();
  const puzzle = "One space puzzle";
  await move("Lamp", "puzzle");
  expect(await titles()).toEqual(["Lamp", puzzle, "Ball", "Kite"]);
  await move("puzzle", null);
  expect(await titles()).toEqual(["Lamp", "Ball", "Kite", puzzle]);
  await move("Ball", "puzzle");
  await move("Ball", "puzzle");
  expect(await titles()).toEqual(["Lamp", "Kite", "Ball", puzzle]);

  // A form that is open somewhere else can still be saved.
  expect((await list()).wishes.map(({ revision }) => revision)).toEqual([1, 1, 1, 1]);
  await owner.mutation(api.owner.wishes.withdraw, { wishId: ids.Kite!, revision: 1 });
  await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish("Book") });
  expect(await titles()).toEqual(["Lamp", "Ball", puzzle, "Book"]);
  await expect(move("Ball", "Kite")).rejects.toMatchObject(refused("not_found"));
  await expect(move("Kite", "Ball")).rejects.toMatchObject(refused("not_found"));
  expect(await titles()).toEqual(["Lamp", "Ball", puzzle, "Book"]);
});

test("guests see the new order, and nothing of the ideas in between", async () => {
  const { move, team, reserve, links, openAs } = await withIdeas();
  const parent = await openAs(links.class);
  const other = await parent.see();
  const before = await team.see();
  expect(before.wishes.map(({ title }) => title)).toEqual(["Ball", "Lamp"]);

  await move("Lamp", "Ball");
  const after = await team.see();
  expect(after.marker).not.toBe(before.marker);
  // Everything else is the same, so whoever has the old page open can still choose.
  expect(after.wishes).toEqual([...before.wishes].reverse());
  expect(JSON.stringify(after)).not.toMatch(/order|Kite/);

  // Kite is not on this link, so its place is nobody's business.
  await move("Kite", "Lamp");
  expect(await team.see()).toEqual(after);
  expect(await parent.see()).toEqual(other);
  expect(await reserve(links.class, parent.session, "Mars")).toMatchObject({
    outcome: "reserved",
  });
});

test("everyone sees what is most wanted, and only the organiser sees tags", async () => {
  const { links, openAs, editPuzzle, puzzle } = await withOwners();
  const people = [await openAs(links.class), await openAs(links.leo)];
  await editPuzzle(() => ({ mostWanted: false, tags: [" Rainy  days ", "Aunt Mia"] }));
  expect(await puzzle()).toMatchObject({ mostWanted: false, tags: ["Rainy  days", "Aunt Mia"] });
  for (const { see } of people) expect((await see()).wishes[0]).toMatchObject({ mostWanted: false });
  await editPuzzle(() => ({ mostWanted: true }));
  for (const { see } of people) {
    const view = await see();
    expect(view.wishes[0]).toMatchObject({ mostWanted: true });
    expect(JSON.stringify(view)).not.toMatch(/tags|Rainy|Mia/);
  }
});
