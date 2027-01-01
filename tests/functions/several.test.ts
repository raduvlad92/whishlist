import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { findFault } from "../../convex/lib/faults.ts";
import { MAX_PLEDGES } from "../../shared/commitments.ts";
import type { GuestWish } from "../../shared/contracts.ts";
import { type Link, withSocks } from "../fixtures/leo.ts";
import { editable, refused, simpleWish, withOwners } from "./owners.ts";

/** Leo's list with socks that several people can get. */
async function withPairs(copies: number | "any") {
  const context = await withOwners(withSocks(copies));
  const { t, links, exchange, view, reserve, wishId } = context;
  const arrive = async (link: Link = links.family) => {
    const session = (await exchange(link))!;
    return {
      session,
      take: () => reserve(link, session, ""),
      see: async () => (await view(link, session))!.wishes[0] as GuestWish,
    };
  };
  const inspect = () => t.query(internal.testing.inspectWish, { wishId });
  const setCopies = (copies: number | "any") => context.editPuzzle(() => ({ copies }));
  return { ...context, arrive, inspect, setCopies };
}
const taken = { outcome: "conflict", code: "already_reserved" };

test("as many people can get it as the organiser wants, each of them one", async () => {
  const { arrive, inspect, links } = await withPairs(2);
  const maria = await arrive(links.class);
  const grandma = await arrive();
  const uncle = await arrive();
  expect(await uncle.see()).toMatchObject({ status: "available", left: 2 });

  expect(await maria.take()).toMatchObject({ outcome: "reserved" });
  expect(await maria.take()).toEqual({ outcome: "conflict", code: "already_yours" });
  expect(await maria.see()).toMatchObject({ status: "mine", left: 1 });
  expect(await uncle.see()).toMatchObject({ status: "available", left: 1 });
  expect(await grandma.take()).toMatchObject({ outcome: "reserved" });
  expect(await uncle.see()).toMatchObject({ status: "covered", left: 0 });
  expect(await uncle.see()).not.toHaveProperty("receipt");
  expect(await uncle.take()).toEqual(taken);
  const { holders, commitments } = await inspect();
  expect(holders).toEqual(commitments.map(({ _id }) => _id));
});

test("whoever lets go of one makes room for somebody else, whichever it was", async () => {
  for (const first of [true, false]) {
    const { arrive, change, mine, inspect, t, wishId } = await withPairs(2);
    const [maria, grandma, uncle] = [await arrive(), await arrive(), await arrive()];
    await maria.take();
    await grandma.take();
    const [leaving, staying] = first ? [maria, grandma] : [grandma, maria];
    const [receipt] = await mine(leaving.session);
    await change(leaving.session, receipt!, "release");
    expect(await staying.see()).toMatchObject({ status: "mine" });
    expect(await leaving.see()).toMatchObject({ status: "available", left: 1 });
    expect(await uncle.take()).toMatchObject({ outcome: "reserved" });
    expect(await leaving.take()).toEqual(taken);
    expect((await inspect()).holders).toHaveLength(2);
    expect(await t.run((ctx) => findFault(ctx, wishId))).toBeNull();
  }
});

test("without a limit there is always one left", async () => {
  const { arrive, t, wishId } = await withPairs("any");
  for (let guest = 0; guest < 5; guest++) {
    expect(await (await arrive()).take()).toMatchObject({ outcome: "reserved" });
  }
  const last = await arrive();
  expect(await last.see()).toMatchObject({ status: "available", left: "any" });

  // Everything that shows them reads all of them at once, so at some point there are enough.
  await t.run(async (ctx) => {
    const slot = (await ctx.db.query("wishSlots").collect()).find((one) => one.wishId === wishId)!;
    const others = Array.from({ length: MAX_PLEDGES - 1 }, () => slot.commitmentId!);
    await ctx.db.patch("wishSlots", slot._id, { others });
  });
  expect(await last.see()).toMatchObject({ status: "covered" });
  expect(await last.take()).toEqual(taken);
});

test("somebody who is missing from the places, or is there twice, is a fault", async () => {
  const { arrive, t, wishId } = await withPairs(3);
  for (let guest = 0; guest < 2; guest++) await (await arrive()).take();
  const fault = () => t.run((ctx) => findFault(ctx, wishId));
  const slot = (await t.run((ctx) => ctx.db.query("wishSlots").collect()))[0]!;
  expect(await fault()).toBeNull();
  for (const others of [undefined, [slot.commitmentId!], [...slot.others!, ...slot.others!]]) {
    await t.run((ctx) => ctx.db.patch("wishSlots", slot._id, { others }));
    expect(await fault()).toBe("allocation");
  }
});

/** The organiser must not learn how many were taken, not even by trying out numbers. */
test("fewer than were taken is no mistake, and nobody loses theirs", async () => {
  const { arrive, setCopies, list, links, exchange, view } = await withPairs(3);
  const guests = [await arrive(), await arrive()];
  for (const guest of guests) await guest.take();
  const late = await arrive();
  await setCopies(1);
  expect((await list()).wishes[0]).toMatchObject({ copies: 1 });
  for (const guest of guests) expect(await guest.see()).toMatchObject({ status: "mine" });
  expect(await late.see()).toMatchObject({ status: "covered", left: null });
  expect(await late.take()).toEqual(taken);

  await setCopies(3);
  expect(await late.see()).toMatchObject({ status: "available", left: 1 });
  // What is left would tell Leo that somebody has one.
  const leo = (await exchange(links.leo))!;
  const own = (await view(links.leo, leo))!.wishes[0];
  expect(own).not.toHaveProperty("left");
  expect(own).not.toHaveProperty("copies");
  expect(JSON.stringify(await list())).not.toMatch(/left|taken|holder/);
});

test("the organiser sees everybody who has one after agreeing to, and can cancel for one", async () => {
  const { arrive, owner, listId, inspect } = await withPairs(3);
  const maria = await arrive();
  const grandma = await arrive();
  await maria.take();
  await grandma.take();
  const review = async () => (await owner.query(api.coordination.gifts.review, { listId }))![0]!;
  const { copies, taken } = await review();
  expect(copies).toBe(3);
  expect(taken).toHaveLength(2);
  const { id: commitmentId, revision } = taken[0]!;
  await owner.mutation(api.coordination.gifts.cancel, { commitmentId, revision });
  expect((await review()).taken).toHaveLength(1);
  expect((await inspect()).holders).toEqual([taken[1]!.id]);
  expect(await maria.see()).toMatchObject({ status: "mine", receipt: { state: "cancelled" } });
  expect(await grandma.see()).toMatchObject({ status: "mine", receipt: { state: "reserved" } });
});

test("only ideas that somebody can have alone can be for several people", async () => {
  const { owner, listId, list } = await withPairs(1);
  const add = (wish: object) =>
    owner.mutation(api.owner.wishes.add, {
      listId,
      wish: { ...simpleWish("Something"), ...wish },
    });
  const option = { id: null, label: "", price: { amountMinor: 100, currency: "EUR" }, offers: [] };
  const fund = { kind: "contribution", options: [option] };
  const either = { kind: "any_one", options: [1, 2].map((n) => ({ ...option, label: `${n}` })) };
  for (const wish of [fund, either]) {
    await add(wish);
    await expect(add({ ...wish, copies: 2 })).rejects.toMatchObject(refused("invalid"));
  }
  for (const copies of [0, 1.5, 21]) {
    await expect(add({ copies })).rejects.toMatchObject(refused("invalid"));
  }
  await add({ copies: "any" });
  const { wishes } = await list();
  expect(wishes.at(-1)).toMatchObject({ copies: "any" });
  expect(editable(wishes.at(-1)!)).toMatchObject({ copies: "any" });
});
