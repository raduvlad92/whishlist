import type { FunctionArgs } from "convex/server";
import { expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import { copyable } from "../../web/owner/privateIdea.ts";
import { fieldsFrom, readFields } from "../../web/owner/wishForm.ts";
import { party, plainLink, refused, refusedMore, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

type Fields = FunctionArgs<typeof api.owner.privateIdeas.add>["idea"];

const NOTE = "She admired it in the window.\nDo not tell Tom what it costs";
const ring: Fields = {
  profileName: "Anna",
  title: "Silver ring",
  details: "Size 54",
  price: { amountMinor: 8_050, currency: "EUR" },
  url: "https://jeweller.example.com/silver-ring",
  note: NOTE,
  date: "2027-05-02",
  tags: ["Anniversary secret"],
};
const nothing: Fields = {
  profileName: "Anna",
  title: "",
  details: "",
  price: null,
  url: "",
  note: null,
  date: null,
  tags: [],
};

async function withRing() {
  const context = await withOwners();
  const { owner } = context;
  const { add, update, setStatus, remove, mine } = api.owner.privateIdeas;
  const ideaId = await owner.mutation(add, { idea: ring });
  const saved = async () => (await owner.query(mine, {})).ideas.find(({ id }) => id === ideaId)!;
  const edit = async (idea: Partial<Fields>, revision?: number) =>
    owner.mutation(update, {
      ideaId,
      revision: revision ?? (await saved()).revision,
      idea: { ...ring, ...idea },
    });
  return {
    ...context,
    ideaId,
    saved,
    edit,
    people: async () => (await owner.query(mine, {})).people,
    setStatus: (status: "open" | "bought" | "dismissed") =>
      owner.mutation(setStatus, { ideaId, status }),
    remove: (revision: number) => owner.mutation(remove, { ideaId, revision }),
  };
}

test("an idea is kept for someone who has neither a list nor an account", async () => {
  const { t, saved, people } = await withRing();
  expect(await saved()).toMatchObject({ ...ring, status: "open", settledAt: null });
  expect(await people()).toEqual(["Leo", "Anna"]);
  const accounts = await t.run((ctx) => ctx.db.query("accounts").collect());
  expect(accounts).toHaveLength(2);
});

test("a link or a note alone is enough, but nothing at all is not", async () => {
  const { owner } = await withOwners();
  const add = (fields: Partial<Fields>) =>
    owner.mutation(api.owner.privateIdeas.add, { idea: { ...nothing, ...fields } });
  await add({ url: "shop.example.com/a?utm_source=x" });
  await add({ note: "Likes the sea" });
  const { ideas } = await owner.query(api.owner.privateIdeas.mine, {});
  expect(ideas).toMatchObject([
    { title: "", note: "Likes the sea" },
    { title: "", url: "https://shop.example.com/a" },
  ]);
  const wrong: Partial<Fields>[] = [
    {},
    { note: "  " },
    { details: "Size 54" },
    { title: "Ring", profileName: " " },
    { url: "http://192.168.0.1/" },
    { title: "Ring", date: "2027-02-30" },
    { title: "Ring", price: { amountMinor: 0, currency: "EUR" } },
    { title: "Ring", tags: ["A", "a"] },
  ];
  for (const fields of wrong) {
    await expect(add(fields)).rejects.toMatchObject(refused("invalid"));
  }
});

test("nobody else can see or change a private idea", async () => {
  const { t, stranger, ideaId, saved } = await withRing();
  const { mine, update, setStatus, remove } = api.owner.privateIdeas;
  const before = await saved();
  expect(await stranger.query(mine, {})).toEqual({ ideas: [], people: [] });
  await expect(t.query(mine, {})).rejects.toThrow("Not signed in");
  const attempts = [
    stranger.mutation(update, { ideaId, revision: 1, idea: ring }),
    stranger.mutation(setStatus, { ideaId, status: "bought" }),
    stranger.mutation(remove, { ideaId, revision: 1 }),
  ];
  for (const attempt of attempts) {
    await expect(attempt).rejects.toMatchObject(refused("not_found"));
  }
  expect(await saved()).toEqual(before);
});

test("what was bought keeps its day, and can be opened again", async () => {
  const { saved, setStatus, edit } = await withRing();
  const { revision } = await saved();
  await setStatus("bought");
  const { settledAt: day } = await saved();
  expect(day).toBeGreaterThan(0);
  vi.advanceTimersByTime(3 * DAY);
  await setStatus("bought");
  expect(await saved()).toMatchObject({ status: "bought", settledAt: day });
  // A form that was open meanwhile can still be saved, and does not undo this.
  await edit({ title: "Gold ring" }, revision);
  expect(await saved()).toMatchObject({ title: "Gold ring", status: "bought", settledAt: day });
  await setStatus("dismissed");
  const { status, settledAt } = await saved();
  expect(status).toBe("dismissed");
  expect(settledAt).toBeGreaterThanOrEqual(day! + 3 * DAY);
  await setStatus("open");
  expect(await saved()).toMatchObject({ status: "open", settledAt: null });
});

test("an older version neither overwrites nor deletes a newer one", async () => {
  const { t, saved, edit, remove } = await withRing();
  const { revision } = await saved();
  await edit({ details: "Size 56" });
  await expect(edit({ details: "Size 50" }, revision)).rejects.toMatchObject(refused("conflict"));
  await expect(remove(revision)).rejects.toMatchObject(refused("conflict"));
  expect(await saved()).toMatchObject({ details: "Size 56" });
  await remove(revision + 1);
  expect(await t.run((ctx) => ctx.db.query("privateIdeas").collect())).toEqual([]);
});

test("a person is forgotten once nothing is for them any more", async () => {
  const { owner, listId, list, people, edit, saved, remove } = await withRing();
  await edit({ profileName: "Hanna" });
  expect(await people()).toEqual(["Leo", "Hanna"]);
  await edit({ profileName: "Leo" });
  expect(await people()).toEqual(["Leo"]);

  // Leo still has the idea when the list turns out to be for someone else.
  const { revision } = await list();
  const renamed = { ...party, profileName: "Mia" };
  await owner.mutation(api.owner.lists.update, { listId, revision, list: renamed });
  expect((await people()).sort()).toEqual(["Leo", "Mia"]);
  await remove((await saved()).revision);
  expect(await people()).toEqual(["Mia"]);
  expect((await list()).profileName).toBe("Mia");
});

test("a misspelt name can be corrected even when no more people fit", async () => {
  const { owner, edit, people } = await withRing();
  const add = (profileName: string) =>
    owner.mutation(api.owner.privateIdeas.add, { idea: { ...ring, profileName } });
  while ((await people()).length < LIMITS.profiles) await add(`Friend ${(await people()).length}`);
  await expect(add("One more")).rejects.toMatchObject(refusedMore("profiles"));
  await edit({ profileName: "Hanna" });
  expect(await people()).toHaveLength(LIMITS.profiles);
  expect(await people()).toContain("Hanna");

  // Not if the person it was for is still needed.
  await add("Hanna");
  await expect(edit({ profileName: "One more" })).rejects.toMatchObject(refusedMore("profiles"));
  expect(await people()).not.toContain("One more");
});

test("private ideas have a limit of their own", async () => {
  const { t, owner, saved } = await withRing();
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...row } = (await ctx.db.query("privateIdeas").first())!;
    for (let i = 1; i < LIMITS.privateIdeas; i++) await ctx.db.insert("privateIdeas", row);
  });
  const adding = owner.mutation(api.owner.privateIdeas.add, { idea: ring });
  await expect(adding).rejects.toMatchObject(refusedMore("privateIdeas"));
  expect(await saved()).toMatchObject({ title: ring.title });
});

test("a copy on a list takes only what was reviewed, and the source stays as it is", async () => {
  const { t, owner, listId, links, list, saved, setStatus, edit, openAs } = await withRing();
  await setStatus("bought");
  const source = await saved();
  // What the form shows after "Copy to a list" with the price left out, as it is by default.
  const { wish } = readFields(fieldsFrom({ ...copyable(source), price: null }, "EUR"));
  const wishId = await owner.mutation(api.owner.wishes.add, { listId, wish: wish! });
  expect(await saved()).toEqual(source);

  const copy = (await list()).wishes.find(({ id }) => id === wishId)!;
  expect(copy).toMatchObject({
    ...simpleWish("Silver ring"),
    options: [{ label: "Size 54", price: null, offers: [{ url: ring.url, price: null }] }],
  });

  // On every link there is, for guests and for Leo.
  for (const { id: shareId, label } of await owner.query(api.owner.shares.forList, { listId })) {
    const [{ id: optionId, offers }] = copy.options as [(typeof copy.options)[number]];
    await owner.mutation(api.owner.shares.update, {
      shareId,
      label,
      ...plainLink,
      listRevision: (await list()).revision,
      wishes: [
        {
          wishId,
          revision: copy.revision,
          optionIds: [optionId],
          offerIds: offers.map(({ id }) => id),
        },
      ],
    });
  }
  const seen = await Promise.all(
    Object.values(links).map(async (link) => (await openAs(link)).see()),
  );
  expect(seen.map(({ role }) => role).sort()).toEqual(["guest", "guest", "recipient"]);
  for (const { wishes } of seen) {
    expect(wishes).toMatchObject([{ title: "Silver ring", options: [{ label: "Size 54" }] }]);
  }

  const tables = ["wishes", "options", "shares", "shareSelections"] as const;
  const stored = await t.run(async (ctx) =>
    Promise.all(tables.map((table) => ctx.db.query(table).collect())),
  );
  const everything = JSON.stringify([stored, seen, await list()]);
  for (const secret of ["admired", "Tom", '"amountMinor":8050', "Anniversary", "2027-05-02", "Anna"]) {
    expect(everything).not.toContain(secret);
  }

  // From here on, the two have nothing to do with each other.
  const before = await list();
  await edit({ title: "Something else", note: "Changed my mind" });
  expect(await list()).toEqual(before);
});
