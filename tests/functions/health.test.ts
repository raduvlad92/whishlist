import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import type { Doc } from "../../convex/_generated/dataModel.js";
import type { Attention } from "../../shared/health.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const HOUR = DAY / 24;

async function withChecks() {
  const context = await withOwners(withTelescope);
  const { t, links, exchange, view, reserve, wishes, wishId } = context;
  const attention = (): Promise<Attention[]> =>
    t.query(internal.health.attention, { now: Date.now() });
  const run = async () => {
    for (let round = 0; round < 30; round++) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
  };
  const check = async () => {
    await t.mutation(internal.jobs.consistency.start, {});
    await run();
  };
  const slotOf = (id = wishId) =>
    t.run(async (ctx) => {
      const slots = await ctx.db.query("wishSlots").collect();
      return slots.find((slot) => slot.wishId === id)!;
    });
  const changeSlot = async (change: Partial<Doc<"wishSlots">>, id = wishId) => {
    const { _id } = await slotOf(id);
    await t.run((ctx) => ctx.db.patch("wishSlots", _id, change));
  };
  const parent = (await exchange(links.class))!;
  const other = (await exchange(links.class))!;
  const see = async (session: string, id = wishId) => {
    const list = await view(links.class, session);
    if (list?.role !== "guest") throw new Error("Expected a guest view");
    return list.wishes.find((wish) => wish.id === id)!;
  };
  const take = async (session: string) => {
    const result = await reserve(links.class, session, "Mars");
    if (result.outcome !== "reserved") throw new Error("Could not reserve");
    return result.receipt;
  };
  const fundId = wishes[1]!.id;
  const extras = { attention, run, check, slotOf, changeSlot, parent, other, see, take, fundId };
  return { ...context, ...extras };
}

test("ordinary use never looks like a mistake", async () => {
  const { t, attention, check, take, change, parent, other, tablesUpdatedBy } = await withChecks();
  const receipt = await take(parent);
  await change(parent, receipt, "release");
  const second = await take(other);
  await change(other, second, "confirm");
  expect((await tablesUpdatedBy(check)).filter((table) => table !== "jobRuns")).toEqual([]);
  expect(await attention()).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("jobRuns").collect())).toMatchObject([
    { job: "consistency", finishedAt: expect.any(Number) },
  ]);
});

test("a gift that looks free but isn't can't be chosen until that is sorted out", async () => {
  const context = await withChecks();
  const { attention, check, changeSlot, see, take, reserve, change, links } = context;
  const { parent, other } = context;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const receipt = await take(parent);
  await changeSlot({ commitmentId: null });
  expect((await see(other)).status).toBe("available");
  await check();
  expect(await attention()).toEqual(["allocation"]);
  expect(console.error).toHaveBeenCalledOnce();

  expect((await see(other)).status).toBe("covered");
  expect(await reserve(links.class, other, "Moon")).toEqual({
    outcome: "conflict",
    code: "already_reserved",
  });
  // Whoever has it can still look it up, but not let go of it.
  expect(await context.mine(parent)).toMatchObject([{ id: receipt.id, state: "reserved" }]);
  await expect(change(parent, receipt, "release")).rejects.toThrow();
  // Checking again changes nothing.
  await check();
  expect(await attention()).toEqual(["allocation"]);

  await changeSlot({ commitmentId: receipt.id as Doc<"commitments">["_id"] });
  await check();
  expect(await attention()).toEqual([]);
  expect(await context.slotOf()).not.toHaveProperty("fault");
  expect(await change(parent, receipt, "release")).toMatchObject({ outcome: "changed" });
  expect((await see(other)).status).toBe("available");
});

test("a gift that two people have keeps both, and nobody else gets it", async () => {
  const { t, attention, check, changeSlot, take, mine, parent, other } = await withChecks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await take(parent);
  await changeSlot({ commitmentId: null });
  await take(other);
  await check();
  expect(await attention()).toEqual(["allocation"]);
  expect(await mine(parent)).toHaveLength(1);
  expect(await mine(other)).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query("commitments").collect())).toHaveLength(2);
});

test("pledges that do not add up stop further ones", async () => {
  const context = await withChecks();
  const { t, links, exchange, view, fundId, attention, check, changeSlot } = context;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const grandma = (await exchange(links.family))!;
  const see = async () => {
    const list = await view(links.family, grandma);
    if (list?.role !== "guest") throw new Error("Expected a guest view");
    return list.wishes.find(({ id }) => id === fundId)!;
  };
  const pledge = async () =>
    t.mutation(internal.guest.pledges.make, {
      publicId: links.family.publicId,
      sessionDigest: grandma,
      wishId: fundId,
      amountMinor: 1000,
      view: (await see()).view,
      requestKey: crypto.randomUUID(),
    });
  await changeSlot({ pledged: 500 }, fundId);
  await check();
  expect(await attention()).toEqual(["allocation"]);
  expect(await see()).toMatchObject({ status: "covered" });
  expect(await pledge()).toEqual({ outcome: "conflict", code: "too_much" });

  await changeSlot({ pledged: 0 }, fundId);
  await check();
  expect(await attention()).toEqual([]);
  expect(await pledge()).toMatchObject({ outcome: "reserved" });
});

test("something on a link of another list is noticed", async () => {
  const { t, listId, attention, check } = await withChecks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...list } = (await ctx.db.get("lists", listId))!;
    const otherList = await ctx.db.insert("lists", { ...list, draftKey: "other" });
    const share = await ctx.db.query("shares").first();
    await ctx.db.patch("shares", share!._id, { listId: otherList });
  });
  await check();
  expect(await attention()).toEqual(["exposure"]);
});

test("lists that are closed are left alone", async () => {
  const { attention, check, changeSlot, take, closeList, parent } = await withChecks();
  await take(parent);
  await changeSlot({ commitmentId: null });
  await closeList();
  await check();
  expect(await attention()).toEqual([]);
});

test("several requests without an answer within an hour are too many", async () => {
  const { t, attention } = await withChecks();
  const fail = (requestId: string) =>
    t.mutation(internal.health.recordFailure, { requestId, route: "POST /api/guest/reservations" });
  for (const id of ["a", "b", "c", "d"]) await fail(id);
  expect(await attention()).toEqual([]);
  await fail("e");
  expect(await attention()).toEqual(["guest_errors"]);
  vi.advanceTimersByTime(HOUR + 1000);
  expect(await attention()).toEqual([]);
});

test("a nightly job that does not finish is noticed, and so is one that never starts", async () => {
  const { t, attention, run } = await withChecks();
  await t.mutation(internal.jobs.retention.start, {});
  await run();
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(25 * HOUR);
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(2 * HOUR);
  expect(await attention()).toEqual(["overdue_jobs"]);

  await t.mutation(internal.jobs.retention.start, {});
  await run();
  expect(await attention()).toEqual([]);

  // The very first night, and it fails.
  await t.run(async (ctx) => {
    await ctx.db.insert("jobRuns", { job: "new", startedAt: Date.now(), finishedAt: null });
  });
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(HOUR + 1000);
  expect(await attention()).toEqual(["overdue_jobs"]);
});

test("guests who are still known long after a list was closed are noticed", async () => {
  const { t, attention, run, closeList } = await withChecks();
  await closeList();
  vi.advanceTimersByTime(31 * DAY);
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(2 * DAY);
  expect(await attention()).toEqual(["overdue_jobs"]);
  await t.mutation(internal.jobs.retention.start, {});
  await run();
  expect(await attention()).toEqual([]);
});

test("an account that is not completely gone is noticed", async () => {
  const { t, attention } = await withChecks();
  const account = await t.run((ctx) => ctx.db.query("accounts").first());
  const removal = await t.run((ctx) =>
    ctx.db.insert("deletionLedger", {
      tokenIdentifier: "gone",
      accountId: account!._id,
      requestedAt: Date.now(),
      erasedAt: null,
      receipt: "receipt",
    }),
  );
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(2 * DAY + 1000);
  expect(await attention()).toEqual(["deletion_stuck"]);
  await t.run((ctx) => ctx.db.patch("deletionLedger", removal, { erasedAt: Date.now() }));
  expect(await attention()).toEqual([]);
  vi.advanceTimersByTime(12 * DAY);
  expect(await attention()).toEqual(["sign_in_left"]);
  await t.run((ctx) => ctx.db.patch("deletionLedger", removal, { receipt: null }));
  expect(await attention()).toEqual([]);
});
