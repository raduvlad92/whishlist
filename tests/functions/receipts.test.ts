import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import type { Receipt } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { DAY, setup } from "./setup.ts";

/** Leo's list after a class parent has reserved Mars. */
async function withMarsReserved() {
  const context = await setup();
  const { links, exchange, reserve } = context;
  const parent = (await exchange(links.class))!;
  const grandma = (await exchange(links.family))!;
  const result = await reserve(links.class, parent, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  return { ...context, parent, grandma, receipt: result.receipt };
}

const changedTo = (state: Receipt["state"]) => ({ outcome: "changed", receipt: { state } });
const conflict = (code: string) => ({ outcome: "conflict", code });

test("a gift can be bought, un-bought and released, which reopens it on every link", async () => {
  const { links, parent, grandma, receipt, view, change } = await withMarsReserved();
  const bought = await change(parent, receipt, "confirm");
  expect(bought).toMatchObject(changedTo("bought"));
  const undone = await change(parent, { ...receipt, revision: 2 }, "undo");
  expect(undone).toMatchObject(changedTo("reserved"));
  expect((await view(links.family, grandma))?.wishes[0]).toMatchObject({ status: "covered" });

  const released = await change(parent, { ...receipt, revision: 3 }, "release");
  expect(released).toMatchObject(changedTo("released"));
  for (const [link, session] of [[links.class, parent], [links.family, grandma]] as const) {
    expect((await view(link, session))?.wishes[0]).toMatchObject({ status: "available" });
  }
});

test("a bought gift cannot be released in one step", async () => {
  const { links, parent, grandma, receipt, view, change } = await withMarsReserved();
  await change(parent, receipt, "confirm");
  const attempt = await change(parent, { ...receipt, revision: 2 }, "release");
  expect(attempt).toEqual(conflict("receipt_changed"));
  expect((await view(links.family, grandma))?.wishes[0]).toMatchObject({ status: "covered" });
});

test("only the browser that chose the gift can change it", async () => {
  const { links, grandma, receipt, exchange, change, mine } = await withMarsReserved();
  const otherParent = (await exchange(links.class))!;
  for (const session of [otherParent, grandma]) {
    expect(await change(session, receipt, "release")).toEqual({ outcome: "unavailable" });
    expect(await mine(session)).toEqual([]);
  }
});

test("releasing twice cannot take the gift from the next guest", async () => {
  const { links, wishId, t, parent, grandma, receipt, reserve, change } = await withMarsReserved();
  const requestKey = randomSecret();
  const released = await change(parent, receipt, "release", requestKey);
  expect(await reserve(links.family, grandma, "Galaxy")).toMatchObject({ outcome: "reserved" });

  // The retry only repeats the first answer, and a new attempt finds nothing left to release.
  expect(await change(parent, receipt, "release", requestKey)).toEqual(released);
  expect(await change(parent, { ...receipt, revision: 2 }, "release")).toEqual(
    conflict("receipt_changed"),
  );
  const { holders, commitments } = await t.query(internal.testing.inspectWish, { wishId });
  const holder = commitments.find(({ _id }) => _id === holders[0]);
  expect(holder).toMatchObject({ state: "reserved", snapshot: { optionLabel: "Galaxy" } });
});

test("a retry repeats the first answer, and an outdated page changes nothing", async () => {
  const { parent, receipt, change, mine } = await withMarsReserved();
  const requestKey = randomSecret();
  const first = await change(parent, receipt, "confirm", requestKey);
  expect(await change(parent, receipt, "confirm", requestKey)).toEqual(first);
  expect(await change(parent, receipt, "release", requestKey)).toEqual(
    conflict("request_key_reused"),
  );
  expect(await change(parent, receipt, "release")).toEqual(conflict("receipt_changed"));
  expect(await mine(parent)).toMatchObject([{ state: "bought", revision: 2 }]);
});

test("a gift stays manageable after its link is turned off", async () => {
  const { t, links, parent, grandma, receipt, view, change, mine } = await withMarsReserved();
  await t.mutation(internal.testing.setShare, { publicId: links.class.publicId, state: "revoked" });

  expect(await view(links.class, parent)).toBeNull();
  expect(await mine(parent)).toEqual([{ ...receipt, listTitle: null }]);
  expect(await change(parent, receipt, "release")).toMatchObject(changedTo("released"));
  expect(await mine(parent)).toEqual([]);
  expect((await view(links.family, grandma))?.wishes[0]).toMatchObject({ status: "available" });
});

test("closing the list makes receipts read-only, and after 30 days they are gone", async () => {
  const { parent, receipt, change, mine, closeList } = await withMarsReserved();
  await closeList();
  expect(await mine(parent)).toEqual([{ ...receipt, listTitle: null, readOnly: true }]);
  expect(await change(parent, receipt, "release")).toEqual(conflict("read_only"));
  vi.advanceTimersByTime(29 * DAY);
  // Closing it again gives nobody more time.
  await closeList();
  expect(await mine(parent)).toHaveLength(1);
  vi.advanceTimersByTime(2 * DAY);
  expect(await mine(parent)).toEqual([]);
  expect(await change(parent, receipt, "release")).toEqual({ outcome: "unavailable" });
});

test("buying a gift is invisible to everyone else, and Leo never sees any of it", async () => {
  const { links, parent, grandma, receipt, exchange, view, change } = await withMarsReserved();
  const leo = (await exchange(links.leo))!;
  const seenByGrandma = await view(links.family, grandma);
  const seenByLeo = await view(links.leo, leo);

  await change(parent, receipt, "confirm");
  await change(parent, { ...receipt, revision: 2 }, "undo");
  expect(await view(links.family, grandma)).toEqual(seenByGrandma);

  await change(parent, { ...receipt, revision: 3 }, "release");
  expect((await view(links.family, grandma))?.marker).not.toBe(seenByGrandma?.marker);
  expect(await view(links.leo, leo)).toEqual(seenByLeo);
});

/** Like reservations: updating a row that other gifts share would make unrelated guests collide. */
test("changing a gift updates only that gift's own rows", async () => {
  const { parent, receipt, change, tablesUpdatedBy } = await withMarsReserved();
  expect(await tablesUpdatedBy(() => change(parent, receipt, "release"))).toEqual([
    "commitments",
    "wishSlots",
  ]);
});
