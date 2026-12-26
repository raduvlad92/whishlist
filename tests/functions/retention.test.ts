import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { TableNames } from "../../convex/_generated/dataModel.js";
import { withTelescope } from "../fixtures/leo.ts";
import { party, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const { lists, imports, account } = api.owner;

/** A little more, because the simulated backend is a moment ahead of the test. */
const wait = (days: number) => vi.advanceTimersByTime(days * DAY + 1000);

async function withSweeps() {
  const context = await withOwners(withTelescope);
  const { t, listId, reserve, links } = context;
  /** What the clock does every night, until nothing is left to do. */
  const sweep = async () => {
    await t.mutation(internal.jobs.retention.start, {});
    for (let round = 0; round < 30; round++) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter(({ state }) => state.kind === "failed")).toEqual([]);
  };
  const rows = <Table extends TableNames>(table: Table) =>
    t.run((ctx) => ctx.db.query(table).collect());
  const reserveMars = async (session: string) => {
    const result = await reserve(links.class, session, "Mars");
    if (result.outcome !== "reserved") throw new Error("Could not reserve");
    return result.receipt;
  };
  const review = () => context.owner.query(api.coordination.gifts.review, { listId });
  return { ...context, sweep, rows, reserveMars, review };
}

test("30 days after closing, nothing says any more who chose what", async () => {
  const context = await withSweeps();
  const { links, exchange, reserveMars, leaveName, issue, mine, recover, closeList } = context;
  const { sweep, rows, review, list } = context;
  const parent = (await exchange(links.class))!;
  const receipt = await reserveMars(parent);
  await leaveName(parent, receipt, "Maria");
  await closeList();
  const before = await list();

  vi.advanceTimersByTime(30 * DAY - 60_000);
  await issue(parent, receipt);
  await sweep();
  expect((await review())![0]!.taken).toMatchObject([{ name: "Maria" }]);
  expect(await mine(parent)).toHaveLength(1);
  const link = (await issue(parent, receipt))!;

  vi.advanceTimersByTime(61_000);
  await sweep();
  // That it was chosen, and which one, is still there. The organiser may want to know later.
  expect((await review())![0]!.taken).toMatchObject([
    { name: null, optionLabel: "Mars", state: "reserved" },
  ]);
  const [commitment] = await rows("commitments");
  expect(commitment).not.toHaveProperty("guestName");
  // The link may have been for one person only.
  expect(commitment).not.toHaveProperty("shareId");
  expect(await rows("receiptGrants")).toEqual([]);
  expect(await rows("recoveries")).toEqual([]);
  expect(await mine(parent)).toEqual([]);
  expect(await recover(link)).toBeNull();
  expect(await list()).toEqual(before);
});

test("a list with more ideas than fit into one step is done completely, and only once", async () => {
  const { t, owner, listId, closeList, sweep, rows, stranger } = await withSweeps();
  const open = await stranger.mutation(lists.create, {
    draftKey: "open",
    list: party,
    wishes: ["Ball"],
  });
  for (let count = 0; count < 25; count++) {
    await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish(`Idea ${count}`) });
  }
  await t.run(async (ctx) => {
    for (const { _id: wishId } of await ctx.db.query("wishes").collect()) {
      const [option] = await ctx.db
        .query("options")
        .withIndex("by_wish_and_order", (q) => q.eq("wishId", wishId))
        .collect();
      const agreed = { wishTitle: "", optionLabel: "", price: null, kind: "exact", terms: [] };
      await ctx.db.insert("commitments", {
        wishId,
        optionId: option!._id,
        state: "reserved",
        guestName: "Maria",
        revision: 1,
        snapshot: agreed as never,
      });
    }
  });
  await closeList();
  wait(30);
  await sweep();
  const named = (await rows("commitments")).filter(({ guestName }) => guestName);
  const wishes = new Map((await rows("wishes")).map((wish) => [wish._id, wish.listId]));
  expect(named.map(({ wishId }) => wishes.get(wishId))).toEqual([open]);

  const forgetting = async () => {
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    return jobs.filter(({ name }) => name.includes("forgetGuests")).length;
  };
  const steps = await forgetting();
  expect(steps).toBeGreaterThan(1);
  await sweep();
  expect(await forgetting()).toBe(steps);
});

test("what guests let go of goes completely, however much that is", async () => {
  const { t, links, exchange, reserveMars, change, closeList, sweep, rows } = await withSweeps();
  const parent = (await exchange(links.class))!;
  await change(parent, await reserveMars(parent), "release");
  const kept = await reserveMars(parent);
  await t.run(async (ctx) => {
    const [released] = await ctx.db.query("commitments").collect();
    const { _id, _creationTime, ...again } = released!;
    for (let count = 0; count < 250; count++) {
      const state = count % 2 ? "released" : "cancelled";
      await ctx.db.insert("commitments", { ...again, state });
    }
  });
  await closeList();
  wait(30);
  await sweep();
  expect(await rows("commitments")).toMatchObject([{ _id: kept.id, state: "reserved" }]);
  expect(await rows("receiptGrants")).toEqual([]);
  expect(await rows("lists")).toMatchObject([{ guestsForgotten: true }]);
});

test("a guest's browser is forgotten once nothing in it is valid any more", async () => {
  const { links, exchange, reserveMars, mine, sweep, rows, wishId } = await withSweeps();
  const visitor = (await exchange(links.family))!;
  const parent = (await exchange(links.class))!;
  await reserveMars(parent);
  const digests = async () => (await rows("guestSessions")).map(({ digest }) => digest);

  // Browsing ends after 30 days, looking after a gift does not.
  wait(30);
  await sweep();
  expect(await digests()).toEqual([parent]);
  expect(visitor).not.toBe(parent);
  expect(await rows("shareGrants")).toEqual([]);
  expect(await mine(parent)).toHaveLength(1);
  // Nobody repeats a request after so long.
  expect(await rows("operations")).toEqual([]);

  wait(335);
  await sweep();
  expect(await digests()).toEqual([]);
  expect(await rows("receiptGrants")).toEqual([]);
  // The gift stays taken. The organiser can still free it.
  expect(await rows("wishSlots")).toContainEqual(
    expect.objectContaining({ wishId, commitmentId: expect.any(String) }),
  );
});

test("requests can be repeated for a while", async () => {
  const { links, exchange, reserve, sweep } = await withSweeps();
  const parent = (await exchange(links.class))!;
  const first = await reserve(links.class, parent, "Mars", { requestKey: "k".repeat(43) });
  wait(6);
  await sweep();
  expect(await reserve(links.class, parent, "Mars", { requestKey: "k".repeat(43) })).toEqual(first);
});

test("an organiser's browser is forgotten, with what it agreed to see", async () => {
  const { t, owner, listId, sweep, rows } = await withSweeps();
  await owner.mutation(account.rememberBrowser, { digest: "a".repeat(43) });
  await t.run(async (ctx) => {
    const session = await ctx.db.query("ownerSessions").unique();
    await ctx.db.insert("reveals", { ownerSessionId: session!._id, listId });
  });
  wait(29);
  await sweep();
  expect(await rows("reveals")).toHaveLength(1);
  wait(1);
  await sweep();
  expect(await rows("ownerSessions")).toEqual([]);
  expect(await rows("reveals")).toEqual([]);
});

test("only the newest marker of a link stays, so guests notice nothing", async () => {
  const context = await withSweeps();
  const { links, exchange, read, reserveMars, change, sweep, rows } = context;
  const parent = (await exchange(links.class))!;
  let receipt = await reserveMars(parent);
  for (const action of ["confirm", "undo", "release"] as const) {
    const result = await change(parent, receipt, action);
    if (result.outcome === "changed") receipt = result.receipt;
  }
  const before = await rows("shareMarkers");
  const view = await read(links.class, parent);
  await sweep();
  // Something else may still be on its way to a browser.
  expect(await rows("shareMarkers")).toEqual(before);

  wait(1);
  await sweep();
  const after = await rows("shareMarkers");
  expect(after.length).toBeLessThan(before.length);
  expect(new Set(after.map(({ shareId }) => shareId)).size).toBe(after.length);
  expect(after).toHaveLength((await rows("shares")).length);
  expect(await read(links.class, parent)).toEqual(view);
});

test("pasted links are deleted a week after the last decision about them", async () => {
  const { owner, listId, sweep, rows } = await withSweeps();
  const start = (draftKey: string, text: string) =>
    owner.mutation(imports.start, { listId, draftKey, text });
  const done = await start("done", "https://example.com/a");
  const open = await start("open", "https://example.com/b\nhttps://example.com/c");
  const skip = async (batchId: string) => {
    const [row] = (await owner.query(imports.get, { batchId }))!.rows;
    await owner.mutation(imports.skip, { rowId: row!.id, skipped: true });
  };
  await skip(done);
  const batches = async () => (await rows("batches")).map(({ _id }) => _id);

  wait(5);
  await sweep();
  expect(await batches()).toEqual([done, open]);
  wait(1);
  await sweep();
  expect(await batches()).toEqual([open]);
  expect(await rows("batchRows")).toHaveLength(2);

  // Every decision gives the other links more time.
  wait(20);
  await skip(open);
  wait(29);
  await sweep();
  expect(await batches()).toEqual([open]);
  wait(1);
  await sweep();
  expect(await batches()).toEqual([]);
  expect(await rows("batchRows")).toEqual([]);
});

test("closing a list gives up what was pasted into it", async () => {
  const { owner, listId, closeList, sweep, rows } = await withSweeps();
  await owner.mutation(imports.start, { listId, draftKey: "a", text: "https://example.com/a" });
  await closeList();
  wait(6);
  await sweep();
  expect(await rows("batches")).toEqual([]);
});

test("a batch from before we kept its age gets all of its time", async () => {
  const { t, owner, listId, sweep, rows } = await withSweeps();
  await owner.mutation(imports.start, { listId, draftKey: "a", text: "https://example.com/a" });
  await t.run(async (ctx) => {
    const batch = await ctx.db.query("batches").unique();
    await ctx.db.patch("batches", batch!._id, { touchedAt: undefined });
  });
  await sweep();
  wait(29);
  await sweep();
  expect(await rows("batches")).toHaveLength(1);
  wait(1);
  await sweep();
  expect(await rows("batches")).toEqual([]);
});
