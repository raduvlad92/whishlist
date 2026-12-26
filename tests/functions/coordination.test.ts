import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { refused, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

/** Leo's list with the telescope, where a class parent has reserved Mars. */
async function withMarsReserved() {
  const context = await withOwners(withTelescope);
  const { t, owner, stranger, listId, links, wishes, exchange, reserve, view } = context;
  const parent = (await exchange(links.class))!;
  const grandma = (await exchange(links.family))!;
  const result = await reserve(links.class, parent, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  const review = async (who = owner) => who.query(api.coordination.gifts.review, { listId });
  const cancel = (gift: { id: string; revision: number }, who = owner) => {
    const args = { commitmentId: gift.id, revision: gift.revision };
    return who.mutation(api.coordination.gifts.cancel, args);
  };
  const pledge = async (session: string, euros: number) => {
    const list = await view(links.family, session);
    if (list?.role !== "guest") throw new Error("Expected a guest view");
    const made = await t.mutation(internal.guest.pledges.make, {
      publicId: links.family.publicId,
      sessionDigest: session,
      wishId: wishes[1]!.id,
      amountMinor: euros * 100,
      view: list.wishes[1]!.view,
      requestKey: randomSecret(),
    });
    if (made.outcome !== "reserved") throw new Error("Could not pledge");
    return made.receipt;
  };
  const steps = { review, cancel, pledge, stranger };
  return { ...context, ...steps, parent, grandma, receipt: result.receipt };
}

test("the organiser can look up what was chosen, but not by whom", async () => {
  const { review, pledge, change, parent, grandma, receipt, stranger, t } =
    await withMarsReserved();
  await pledge(grandma, 20);
  const [puzzle, telescope] = (await review())!;
  expect(puzzle).toMatchObject({
    title: "One space puzzle",
    withdrawn: false,
    progress: null,
    taken: [
      { wishTitle: "One space puzzle", optionLabel: "Mars", amount: null, state: "reserved" },
    ],
  });
  expect(telescope).toMatchObject({
    progress: { target: { amountMinor: 120_00 }, missing: { amountMinor: 100_00 } },
    taken: [{ amount: { amountMinor: 20_00, currency: "EUR" }, isLate: false }],
  });
  // Neither which link they had, nor when exactly, because that could give them away.
  const fields = ["amount", "id", "isLate", "name", "optionLabel", "revision", "state", "wishTitle"];
  expect(Object.keys(puzzle!.taken[0]!).sort()).toEqual(fields);
  expect(puzzle!.taken[0]!.name).toBeNull();

  await change(parent, receipt, "confirm");
  expect((await review())![0]!.taken).toMatchObject([{ state: "bought" }]);
  expect(await review(stranger)).toBeNull();
  await expect(t.query(api.coordination.gifts.review, { listId: "x" })).rejects.toThrow();
});

test("a guest can leave a name, which only the organiser sees", async () => {
  const context = await withMarsReserved();
  const { review, pledge, leaveName, view, read, mine, links, parent, grandma, receipt } = context;
  const { tablesUpdatedBy } = context;
  const nameOf = async (index: number) => (await review())![index]!.taken[0]?.name;
  const before = await view(links.family, grandma);

  const signed = await leaveName(parent, receipt, "Maria's mum");
  // Still the same version, so that a page which is open elsewhere can go on.
  expect(signed).toEqual({ ...receipt, guestName: "Maria's mum" });
  expect(await mine(parent)).toEqual([signed]);
  expect(await nameOf(0)).toBe("Maria's mum");
  // Nobody else can tell, not even that something changed.
  expect(await view(links.family, grandma)).toEqual(before);
  expect(JSON.stringify(await read(links.leo, (await context.exchange(links.leo))!))).not.toContain(
    "Maria",
  );

  await leaveName(grandma, await pledge(grandma, 20), "Grandma");
  expect(await nameOf(1)).toBe("Grandma");
  expect(await tablesUpdatedBy(() => leaveName(parent, receipt, null))).toEqual(["commitments"]);
  expect(await nameOf(0)).toBeNull();
});

test("a name belongs to whoever has the gift, for as long as they have it", async () => {
  const context = await withMarsReserved();
  const { t, change, cancel, reserve, leaveName, closeList, links, parent, grandma } = context;
  const { receipt } = context;
  expect(await leaveName(grandma, receipt, "Grandma")).toBeNull();
  expect(await leaveName("nobody", receipt, "Nobody")).toBeNull();

  const names = async () =>
    (await t.run((ctx) => ctx.db.query("commitments").collect())).map(({ guestName }) => guestName);
  await leaveName(parent, receipt, "Maria");
  await change(parent, receipt, "release");
  expect(await names()).toEqual([undefined]);
  expect(await leaveName(parent, receipt, "Maria")).toBeNull();

  const second = await reserve(links.class, parent, "Moon");
  if (second.outcome !== "reserved") throw new Error("Could not reserve");
  expect(second.receipt.guestName).toBeNull();
  await cancel(second.receipt);
  expect(await leaveName(parent, second.receipt, "Maria")).toBeNull();

  const third = await reserve(links.family, grandma, "Galaxy");
  if (third.outcome !== "reserved") throw new Error("Could not reserve");
  await leaveName(grandma, third.receipt, "Grandma");
  await closeList();
  expect(await leaveName(grandma, third.receipt, null)).toBeNull();
  expect((await context.review())![0]!.taken).toMatchObject([{ name: "Grandma" }]);
});

test("only what was reserved a week ago and not bought is worth asking about", async () => {
  const { review, pledge, change, parent, grandma, receipt } = await withMarsReserved();
  await pledge(grandma, 20);
  const late = async () => (await review())!.map(({ taken }) => taken.some(({ isLate }) => isLate));
  vi.setSystemTime(Date.now() + 6.9 * DAY);
  expect(await late()).toEqual([false, false]);
  vi.setSystemTime(Date.now() + 0.2 * DAY);
  expect(await late()).toEqual([true, false]);
  await change(parent, receipt, "confirm");
  expect(await late()).toEqual([false, false]);
});

test("a cancelled reservation frees the gift, and its guest finds out", async () => {
  const context = await withMarsReserved();
  const { links, parent, grandma, receipt, cancel, view, reserve, change, mine } = context;
  const before = (await view(links.family, grandma))!.marker;
  await cancel(receipt);
  const list = await view(links.family, grandma);
  expect(list).toMatchObject({ wishes: [{ status: "available" }, {}] });
  expect(list!.marker).not.toBe(before);

  // The page of the list says so as well, in the place of the idea.
  const cancelled = { id: receipt.id, state: "cancelled", revision: 2 };
  expect(await mine(parent)).toMatchObject([cancelled]);
  expect(await view(links.class, parent)).toMatchObject({
    wishes: [{ status: "mine", receipt: cancelled }],
    unlistedGifts: [],
  });
  const [notice] = await mine(parent);
  expect(await change(parent, notice!, "confirm")).toMatchObject({ outcome: "conflict" });

  // Having seen it must not take the gift from whoever has it by now.
  expect(await reserve(links.family, grandma, "Galaxy")).toMatchObject({ outcome: "reserved" });
  expect(await view(links.class, parent)).toMatchObject({
    wishes: [{ status: "covered" }],
    unlistedGifts: [cancelled],
  });
  expect(await change(parent, notice!, "release")).toMatchObject({ outcome: "changed" });
  expect(await mine(parent)).toEqual([]);
  expect((await view(links.family, grandma))!.wishes[0]).toMatchObject({ status: "mine" });
});

test("a cancelled pledge no longer counts, and there can be a new one", async () => {
  const context = await withMarsReserved();
  const { review, pledge, cancel, change, mine, view, links, grandma, wishes, t } = context;
  const receipt = await pledge(grandma, 20);
  await cancel(receipt);
  const fund = async () => (await view(links.family, grandma))!.wishes[1];
  expect(await fund()).toMatchObject({ status: "mine", receipt: { state: "cancelled" } });
  const total = async () =>
    (await t.query(internal.testing.inspectWish, { wishId: wishes[1]!.id })).pledged;
  expect(await total()).toBe(0);
  expect((await review())![1]!.taken).toEqual([]);
  await pledge(grandma, 50);
  expect(await fund()).toMatchObject({ status: "mine", receipt: { state: "reserved" } });
  const notice = (await mine(grandma)).find(({ state }) => state === "cancelled")!;
  await change(grandma, notice, "release");
  expect(await total()).toBe(50_00);
});

test("nothing is cancelled that was bought or has changed", async () => {
  const { review, cancel, change, parent, receipt, stranger } = await withMarsReserved();
  await expect(cancel(receipt, stranger)).rejects.toMatchObject(refused("not_found"));
  await expect(cancel({ id: "unknown", revision: 1 })).rejects.toMatchObject(refused("not_found"));
  await change(parent, receipt, "confirm");
  const [bought] = (await review())![0]!.taken;
  await expect(cancel(receipt)).rejects.toMatchObject(refused("conflict"));
  await expect(cancel(bought!)).rejects.toMatchObject(refused("conflict"));

  await change(parent, { ...receipt, revision: 2 }, "undo");
  await cancel({ ...receipt, revision: 3 });
  await expect(cancel({ ...receipt, revision: 4 })).rejects.toMatchObject(refused("conflict"));
});

test("a closed list can still be looked at, and a removed idea is there if somebody has it", async () => {
  const { review, cancel, withdrawPuzzle, closeList, receipt } = await withMarsReserved();
  await withdrawPuzzle();
  expect(await review()).toMatchObject([
    { title: "A telescope fund", taken: [] },
    { title: "One space puzzle", withdrawn: true, taken: [{ optionLabel: "Mars" }] },
  ]);
  await closeList();
  expect(await review()).toHaveLength(2);
  await expect(cancel(receipt)).rejects.toMatchObject(refused("not_found"));
});

test("an idea keeps the name under which it was chosen", async () => {
  const { review, editPuzzle } = await withMarsReserved();
  await editPuzzle(() => ({ title: "A board game" }));
  expect(await review()).toMatchObject([
    { title: "A board game", taken: [{ wishTitle: "One space puzzle" }] },
    {},
  ]);
});

test("a private link still leads to a cancelled gift, but there is no new one", async () => {
  const { parent, receipt, cancel, issue, recover, mine } = await withMarsReserved();
  const secret = (await issue(parent, receipt))!;
  await cancel(receipt);
  expect(await issue(parent, receipt)).toBeNull();
  const laptop = (await recover(secret))!;
  expect(await mine(laptop)).toMatchObject([{ state: "cancelled" }]);
});
