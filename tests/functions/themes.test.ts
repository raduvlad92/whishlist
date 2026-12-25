import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import type { ListFields } from "./owners.ts";
import { withOwners } from "./owners.ts";

const { lists } = api.owner;

/** Leo's list, which was saved without a theme, like all lists from before there were any. */
async function withThemes() {
  const context = await withOwners();
  const { owner, listId, list } = context;
  const save = async (change: Partial<ListFields>) => {
    const { title, profileName, currency, occasionDate, theme, revision } = await list();
    const fields = { title, profileName, currency, occasionDate, theme, ...change };
    await owner.mutation(lists.update, { listId, revision, list: fields });
  };
  return { ...context, save };
}

test("guests see the theme that the organiser chose", async () => {
  const { links, openAs, list, save } = await withThemes();
  const guests = [await openAs(links.class), await openAs(links.family)];
  for (const { see } of guests) {
    const before = await see();
    expect(before.theme).toBe("calm");
    await save({ theme: "warm" });
    const after = await see();
    expect(after).toEqual({ ...before, theme: "warm", marker: expect.any(String) });
    expect(after.marker).not.toBe(before.marker);
    await save({ theme: "calm" });
  }
  expect((await list()).theme).toBe("calm");
});

test("an older list is calm, and saving it like that is no news for guests", async () => {
  const { t, listId, links, openAs, list, save } = await withThemes();
  const stored = () => t.run(async (ctx) => (await ctx.db.get("lists", listId))!.theme ?? null);
  const guest = await openAs(links.class);
  const before = await guest.see();
  expect(await stored()).toBeNull();
  expect((await list()).theme).toBe("calm");
  await save({ occasionDate: "2027-03-14" });
  expect(await stored()).toBe("calm");
  expect(await guest.see()).toEqual(before);
});

test("a copy looks like the list it was made from", async () => {
  const { owner, listId, save } = await withThemes();
  const copy = async (title: string) => {
    const fields = { listId, draftKey: title, title, occasionDate: null, wishIds: [] };
    const id = await owner.mutation(lists.copy, fields);
    return (await owner.query(lists.get, { listId: id }))!.theme;
  };
  expect(await copy("From a list without a theme")).toBe("calm");
  await save({ theme: "bright" });
  expect(await copy("From a bright list")).toBe("bright");
});
