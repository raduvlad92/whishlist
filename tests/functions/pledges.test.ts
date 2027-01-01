import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { MAX_PLEDGES } from "../../shared/commitments.ts";
import type { GuestWish, Receipt } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { type Link, withTelescope } from "../fixtures/leo.ts";
import { editable, plain, refused, simpleWish, withOwners } from "./owners.ts";

const euro = (amount: number) => ({ amountMinor: amount * 100, currency: "EUR" as const });
const missing = (amount: number) => ({ progress: { target: euro(120), missing: euro(amount) } });
const conflict = (code: string) => ({ outcome: "conflict", code });

/** Leo's list with the telescope, and two people from the family who have opened their link. */
async function withFund() {
  const context = await withOwners(withTelescope);
  const { t, links, wishes, exchange, view } = context;
  const fundId = wishes[1]!.id;
  const see = async (session: string, link: Link = links.family): Promise<GuestWish> => {
    const list = await view(link, session);
    if (list?.role !== "guest") throw new Error("Expected a guest view");
    return list.wishes.find(({ id }) => id === fundId)!;
  };
  const attempt = async (
    session: string,
    amount: number,
    overrides: { requestKey?: string; view?: string; publicId?: string; wishId?: string } = {},
  ) =>
    t.mutation(internal.guest.pledges.make, {
      publicId: links.family.publicId,
      sessionDigest: session,
      wishId: fundId,
      amountMinor: euro(amount).amountMinor,
      view: overrides.view ?? (await see(session)).view,
      requestKey: randomSecret(),
      ...overrides,
    });
  const pledge = async (session: string, amount: number): Promise<Receipt> => {
    const result = await attempt(session, amount);
    if (result.outcome !== "reserved") throw new Error(`Got ${JSON.stringify(result)}`);
    return result.receipt;
  };
  const adjust = (
    session: string,
    { id, revision }: Receipt,
    amount: number,
    requestKey = randomSecret(),
  ) =>
    t.mutation(internal.guest.pledges.adjust, {
      sessionDigest: session,
      receiptId: id,
      amountMinor: euro(amount).amountMinor,
      revision,
      requestKey,
    });
  const inspect = () => t.query(internal.testing.inspectWish, { wishId: fundId });
  const grandma = (await exchange(links.family))!;
  const uncle = (await exchange(links.family))!;
  return { ...context, fundId, see, attempt, pledge, adjust, inspect, grandma, uncle };
}

test("everyone sees how much is missing, and only the holder sees a pledge", async () => {
  const { see, pledge, grandma, uncle } = await withFund();
  expect(await see(uncle)).toMatchObject({ status: "available", ...missing(120) });
  const receipt = await pledge(grandma, 25);
  expect(receipt).toMatchObject({
    kind: "contribution",
    state: "reserved",
    price: euro(120),
    pledge: { amount: euro(25), ...missing(95) },
  });
  expect(await see(grandma)).toMatchObject({ status: "mine", receipt, ...missing(95) });

  const seen = await see(uncle);
  expect(seen).toMatchObject({ status: "available", ...missing(95) });
  expect(Object.keys(seen)).not.toContain("receipt");
  await pledge(uncle, 40);
  expect(await see(grandma)).toMatchObject({
    receipt: { pledge: { amount: euro(25), ...missing(55) } },
  });
});

test("a pledge above what is missing is refused, not lowered", async () => {
  const { see, attempt, pledge, inspect, exchange, links, grandma, uncle } = await withFund();
  await pledge(grandma, 70);
  const aunt = (await exchange(links.family))!;
  expect(await attempt(uncle, 40)).toMatchObject({ outcome: "reserved" });
  expect(await attempt(aunt, 40)).toEqual(conflict("too_much"));
  expect(await see(aunt)).toMatchObject({ status: "available", ...missing(10) });
  const { pledged, commitments } = await inspect();
  expect(pledged).toBe(11_000);
  expect(commitments).toHaveLength(2);

  await pledge(aunt, 10);
  expect(await see(aunt)).toMatchObject({ status: "mine", ...missing(0) });
  const late = (await exchange(links.family))!;
  expect(await see(late)).toMatchObject({ status: "covered", ...missing(0) });
  expect(await attempt(late, 1)).toEqual(conflict("too_much"));
});

test("one guest has one pledge, and changes that one", async () => {
  const { see, attempt, pledge, adjust, inspect, grandma, uncle } = await withFund();
  await pledge(uncle, 60);
  const first = await pledge(grandma, 20);
  expect(await attempt(grandma, 5)).toEqual(conflict("already_yours"));

  const requestKey = randomSecret();
  const raised = await adjust(grandma, first, 60, requestKey);
  expect(raised).toMatchObject({
    outcome: "changed",
    receipt: { id: first.id, revision: 2, pledge: { amount: euro(60), ...missing(0) } },
  });
  expect(await adjust(grandma, first, 60, requestKey)).toEqual(raised);
  expect(await adjust(grandma, first, 10, requestKey)).toEqual(conflict("request_key_reused"));
  expect(await adjust(grandma, first, 10)).toEqual(conflict("receipt_changed"));

  const second = { ...first, revision: 2 };
  expect(await adjust(grandma, second, 61)).toEqual(conflict("too_much"));
  expect(await adjust(uncle, second, 1)).toEqual({ outcome: "unavailable" });
  await adjust(grandma, second, 15);
  expect(await see(uncle)).toMatchObject({ status: "mine", ...missing(45) });
  expect((await inspect()).pledged).toBe(7_500);
});

test("a pledge can be taken back but never marked as paid", async () => {
  const { see, attempt, pledge, change, inspect, mine, grandma, uncle } = await withFund();
  const receipt = await pledge(grandma, 120);
  expect(await see(uncle)).toMatchObject({ status: "covered" });
  for (const action of ["confirm", "undo"] as const) {
    expect(await change(grandma, receipt, action)).toEqual(conflict("receipt_changed"));
  }
  expect(await change(grandma, receipt, "release")).toMatchObject({
    outcome: "changed",
    receipt: { state: "released", pledge: { progress: { missing: euro(120) } } },
  });
  expect(await mine(grandma)).toEqual([]);
  expect(await see(uncle)).toMatchObject({ status: "available", ...missing(120) });
  expect(await change(grandma, { ...receipt, revision: 2 }, "release")).toEqual(
    conflict("receipt_changed"),
  );
  expect((await inspect()).pledged).toBe(0);

  expect(await attempt(grandma, 30)).toMatchObject({ outcome: "reserved" });
  expect(await see(grandma)).toMatchObject({ status: "mine", ...missing(90) });
});

test("there is a highest number of people, and changing one's mind does not use it up", async () => {
  const { t, attempt, adjust, pledge, change, fundId, grandma, uncle, ...rest } = await withFund();
  const receipt = await pledge(grandma, 1);
  await change(uncle, await pledge(uncle, 1), "release");
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...others } = (await ctx.db
      .query("commitments")
      .withIndex("by_wish", (q) => q.eq("wishId", fundId as never))
      .first())!;
    for (let count = 2; count < MAX_PLEDGES; count++) await ctx.db.insert("commitments", others);
  });
  expect(await attempt(uncle, 1)).toMatchObject({ outcome: "reserved" });
  const late = (await rest.exchange(rest.links.family))!;
  expect(await attempt(late, 1)).toEqual(conflict("full"));
  expect(await adjust(grandma, receipt, 2)).toMatchObject({ outcome: "changed" });
});

test("a retry returns the first pledge, and its key cannot be used for another amount", async () => {
  const { attempt, inspect, grandma } = await withFund();
  const requestKey = randomSecret();
  const first = await attempt(grandma, 30, { requestKey });
  expect(await attempt(grandma, 30, { requestKey })).toEqual(first);
  expect(await attempt(grandma, 31, { requestKey })).toEqual(conflict("request_key_reused"));
  expect((await inspect()).pledged).toBe(3_000);
});

test("a link without the fund says nothing about it and accepts no pledge for it", async () => {
  const { t, links, exchange, view, see, attempt, pledge, wishId, options, fundId, grandma } =
    await withFund();
  const parent = (await exchange(links.class))!;
  const before = await view(links.class, parent);
  expect(JSON.stringify(before)).not.toMatch(/telescope|12000/i);
  const { view: token } = await see(grandma);
  const viaClass = { publicId: links.class.publicId, view: token };
  expect(await attempt(parent, 5, viaClass)).toEqual({ outcome: "unavailable" });
  await pledge(grandma, 25);
  expect(await view(links.class, parent)).toEqual(before);

  // Neither can anybody take all of it, or pledge for something that only one person gets.
  const list = await view(links.family, grandma);
  if (list?.role !== "guest") throw new Error("Expected a guest view");
  const [puzzle, fund] = list.wishes;
  const common = { publicId: links.family.publicId, sessionDigest: grandma };
  const whole = t.mutation(internal.guest.reservations.reserve, {
    ...common,
    wishId: fundId,
    optionId: fund!.options[0]!.id,
    view: fund!.view,
    requestKey: randomSecret(),
  });
  expect(await whole).toEqual({ outcome: "unavailable" });
  expect(options.Mars).toBeDefined();
  expect(await attempt(grandma, 5, { wishId, view: puzzle!.view })).toEqual({
    outcome: "unavailable",
  });
});

test("neither Leo nor the organiser can tell that anybody pledged", async () => {
  const { links, exchange, view, list, pledge, adjust, change, grandma } = await withFund();
  const recipient = (await exchange(links.leo))!;
  const observe = async () => JSON.stringify([await view(links.leo, recipient), await list()]);
  const before = await observe();
  expect(before).toContain("A telescope fund");
  expect(before).not.toContain("progress");
  const receipt = await pledge(grandma, 50);
  expect(await observe()).toBe(before);
  await adjust(grandma, receipt, 20);
  expect(await observe()).toBe(before);
  await change(grandma, { ...receipt, revision: 2 }, "release");
  expect(await observe()).toBe(before);
});

test("a pledge updates no row that a pledge for something else would also update", async () => {
  const { pledge, tablesUpdatedBy, grandma } = await withFund();
  expect(await tablesUpdatedBy(() => pledge(grandma, 10))).toEqual(["guestSessions", "wishSlots"]);
});

test("without the link, a guest can still lower or take back a pledge", async () => {
  const { t, links, pledge, adjust, change, mine, inspect, grandma } = await withFund();
  const receipt = await pledge(grandma, 50);
  await t.mutation(internal.testing.setShare, {
    publicId: links.family.publicId,
    state: "revoked",
  });
  expect(await mine(grandma)).toMatchObject([{ pledge: { amount: euro(50), progress: null } }]);
  // €70 are missing. The answer is the same for less and for more, so nobody can find that out.
  expect(await adjust(grandma, receipt, 51)).toEqual(conflict("too_much"));
  expect(await adjust(grandma, receipt, 121)).toEqual(conflict("too_much"));
  expect(await adjust(grandma, receipt, 20)).toMatchObject({
    receipt: { pledge: { amount: euro(20), progress: null } },
  });
  expect((await inspect()).pledged).toBe(2_000);
  await change(grandma, { ...receipt, revision: 2 }, "release");
  expect((await inspect()).pledged).toBe(0);
});

test("nobody can add to a pledge once the idea was taken back or the list closed", async () => {
  const { owner, list, pledge, adjust, mine, closeList, grandma } = await withFund();
  const receipt = await pledge(grandma, 50);
  const { id: wishId, revision } = (await list()).wishes[1]!;
  await owner.mutation(api.owner.wishes.withdraw, { wishId, revision });
  expect(await mine(grandma)).toMatchObject([{ withdrawn: true, pledge: { amount: euro(50) } }]);
  expect(await adjust(grandma, receipt, 51)).toEqual(conflict("too_much"));
  expect(await adjust(grandma, receipt, 40)).toMatchObject({ outcome: "changed" });

  await closeList();
  expect(await adjust(grandma, { ...receipt, revision: 2 }, 10)).toEqual(conflict("read_only"));
  expect(await mine(grandma)).toMatchObject([{ readOnly: true, pledge: { amount: euro(40) } }]);
});

test("a contribution needs a target, and nothing that belongs to a product", async () => {
  const { owner, listId, list } = await withFund();
  const fund = { ...simpleWish("A bike"), kind: "contribution" as const };
  const option = { ...plain, price: euro(300) };
  const shop = { id: null, url: "https://example.com/bike", price: null };
  for (const options of [
    [plain],
    [{ ...option, price: euro(0) }],
    [{ ...option, price: euro(0.001) }],
    [{ ...option, label: "Red" }],
    [{ ...option, offers: [shop] }],
    [option, option],
  ]) {
    const attempt = owner.mutation(api.owner.wishes.add, { listId, wish: { ...fund, options } });
    await expect(attempt).rejects.toMatchObject(refused("invalid"));
  }
  await owner.mutation(api.owner.wishes.add, { listId, wish: { ...fund, options: [option] } });
  expect((await list()).wishes[2]).toMatchObject({ options: [{ price: euro(300) }] });
});

test.each([true, false])(
  "the form cannot change a shared target or its currency, with pledges: %s",
  async (hasPledges) => {
    const { owner, list, pledge, grandma, everywhere } = await withFund();
    if (hasPledges) await pledge(grandma, 10);
    const save = async (change: Partial<ReturnType<typeof editable>>) => {
      const fund = (await list()).wishes[1]!;
      const { id: wishId, revision } = fund;
      const wish = { ...editable(fund), ...change };
      const links = await everywhere(wishId);
      return owner.mutation(api.owner.wishes.update, { wishId, revision, wish, links });
    };
    const { options } = (await list()).wishes[1]!;
    for (const price of [euro(130), { amountMinor: 12_000, currency: "RON" as const }]) {
      const attempt = save({ options: [{ ...options[0]!, price }] });
      await expect(attempt).rejects.toMatchObject(refused("target_locked"));
    }
    await save({ title: "A telescope" });
    expect((await list()).wishes[1]).toMatchObject({ title: "A telescope", options });
  },
);

/**
 * One person can have a gift, and many can chip in. So whoever did either keeps that, and everyone
 * else gets to see a new idea. The organiser must not be able to tell whether anybody did.
 */
test.each([false, true])(
  "a fund that becomes a gift starts anew, whether or not someone pledged (%s)",
  async (wasPledged) => {
    const { owner, list, pledge, grandma, uncle, view, links, mine } = await withFund();
    if (wasPledged) await pledge(grandma, 50);
    const before = (await list()).wishes;
    const { id: wishId, revision } = before[1]!;
    const wish = { ...editable(before[1]!), kind: "exact" as const };
    const answer = await owner.mutation(api.owner.wishes.update, { wishId, revision, wish });
    const after = (await list()).wishes;
    expect(after.map(({ title }) => title)).toEqual(before.map(({ title }) => title));
    expect(after[1]).toMatchObject({ id: answer, kind: "exact", revision: 1 });
    expect(answer).not.toBe(wishId);

    const seen = (await view(links.family, uncle))!;
    expect(seen.wishes[1]).toMatchObject({ id: answer, kind: "exact", status: "available" });
    if (!wasPledged) return;
    const [receipt] = await mine(grandma);
    expect(receipt).toMatchObject({ withdrawn: true, pledge: { amount: euro(50) } });
  },
);

test("the organiser reviews what was pledged and then changes the target", async () => {
  const context = await withFund();
  const { owner, stranger, fundId: wishId, wishId: puzzleId, list, see, attempt } = context;
  const { mine, pledge, grandma, uncle } = context;
  const review = () => owner.query(api.coordination.targets.review, { wishId });
  const change = (amount: number) =>
    owner.mutation(api.coordination.targets.change, { wishId, amountMinor: amount * 100 });
  expect(await review()).toEqual({ target: euro(120), missing: euro(120) });
  await pledge(grandma, 50);
  expect(await review()).toEqual({ target: euro(120), missing: euro(70) });
  expect(await stranger.query(api.coordination.targets.review, { wishId })).toBeNull();
  expect(await owner.query(api.coordination.targets.review, { wishId: puzzleId })).toBeNull();
  const theirs = stranger.mutation(api.coordination.targets.change, { wishId, amountMinor: 1 });
  await expect(theirs).rejects.toMatchObject(refused("not_found"));
  await expect(change(0)).rejects.toMatchObject(refused("invalid"));

  const { view } = await see(uncle);
  const { revision } = (await list()).wishes[1]!;
  expect(await change(49)).toBe("too_low");
  expect((await list()).wishes[1]).toMatchObject({ revision, options: [{ price: euro(120) }] });
  expect(await change(80)).toBe("changed");
  expect((await list()).wishes[1]).toMatchObject({
    revision: revision + 1,
    options: [{ price: euro(80) }],
  });

  // Whoever still has the old target on their screen looks again before they pledge.
  expect(await attempt(uncle, 10, { view })).toEqual(conflict("changed"));
  const progress = { target: euro(80), missing: euro(30) };
  expect(await see(uncle)).toMatchObject({ status: "available", progress });
  expect(await mine(grandma)).toMatchObject([
    { price: euro(120), pledge: { amount: euro(50), progress } },
  ]);
  expect(await change(50)).toBe("changed");
  expect(await see(uncle)).toMatchObject({ status: "covered" });
});

test("a copy for next year starts without any pledges", async () => {
  const { t, owner, listId, list, pledge, grandma } = await withFund();
  await pledge(grandma, 50);
  const wishIds = (await list()).wishes.map(({ id }) => id);
  const copy = { listId, draftKey: "next", title: "Next year", occasionDate: null, wishIds };
  const id = await owner.mutation(api.owner.lists.copy, copy);
  const fund = (await owner.query(api.owner.lists.get, { listId: id }))!.wishes[1]!;
  expect(fund).toMatchObject({ kind: "contribution", options: [{ price: euro(120) }] });
  const { pledged } = await t.query(internal.testing.inspectWish, { wishId: fund.id });
  expect(pledged).toBe(0);
});
