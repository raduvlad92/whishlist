import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { DAY, setup, withoutList } from "./setup.ts";

/** T08: a class parent chose Mars on a phone and wants to continue on a laptop. */
async function withMarsReserved() {
  const context = await setup();
  const { links, exchange, reserve } = context;
  const phone = (await exchange(links.class))!;
  const result = await reserve(links.class, phone, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  return { ...context, phone, result, receipt: result.receipt };
}

/** Leo's list with something to chip in for. */
async function withFund() {
  const context = await setup(withTelescope);
  const { t, links, wishes, view } = context;
  const { publicId } = links.family;
  const pledge = async (sessionDigest: string, euros: number) => {
    const wish = (await view(links.family, sessionDigest))!.wishes[1]!;
    const result = await t.mutation(internal.guest.pledges.make, {
      publicId,
      sessionDigest,
      wishId: wishes[1]!.id,
      amountMinor: euros * 100,
      view: "view" in wish ? wish.view : "",
      requestKey: randomSecret(),
    });
    if (result.outcome !== "reserved") throw new Error("Could not pledge");
    return result.receipt;
  };
  return { ...context, pledge };
}

test("a private link lets another browser manage the gift, and works once", async () => {
  const { phone, receipt, result, issue, recover, mine, change } = await withMarsReserved();
  const secret = (await issue(phone, receipt))!;
  const laptop = (await recover(secret))!;
  // It says nothing about the list, which has a link of its own.
  expect(await mine(laptop)).toEqual([withoutList(result)]);

  expect(await recover(secret)).toBeNull();
  expect(await recover(randomSecret())).toBeNull();
  // Both browsers have it now, and each can pass it on again.
  expect(await mine(phone)).toHaveLength(1);
  expect(await recover((await issue(laptop, receipt))!)).not.toBeNull();
  expect(await change(laptop, receipt, "release")).toMatchObject({ outcome: "changed" });
  expect(await mine(phone)).toEqual([]);
});

test("a private link is for one gift only", async () => {
  const { exchange, view, reserve, pledge, issue, recover, mine, links } = await withFund();
  const phone = (await exchange(links.family))!;
  const puzzle = await reserve(links.family, phone, "Mars");
  if (puzzle.outcome !== "reserved") throw new Error("Could not reserve");
  await pledge(phone, 20);
  expect(await mine(phone)).toHaveLength(2);

  const laptop = (await recover((await issue(phone, puzzle.receipt))!))!;
  expect((await mine(laptop)).map(({ optionLabel }) => optionLabel)).toEqual(["Mars"]);
  expect(await view(links.family, laptop)).toBeNull();

  // Once the laptop has opened the list as well, the gift is where it belongs.
  await exchange(links.family, laptop);
  const statuses = (await view(links.family, laptop))!.wishes.map(
    (wish) => "status" in wish && wish.status,
  );
  expect(statuses).toEqual(["mine", "available"]);
});

test("two pledges for the same thing can meet in one browser, and both can be managed", async () => {
  const { links, exchange, view, pledge, issue, recover } = await withFund();
  const phone = (await exchange(links.family))!;
  const laptop = (await exchange(links.family))!;
  const first = await pledge(phone, 20);
  await pledge(laptop, 30);
  await recover((await issue(phone, first))!, laptop);

  const list = await view(links.family, laptop);
  if (list?.role !== "guest") throw new Error("Expected a guest view");
  const shown = list.wishes.flatMap((wish) => (wish.status === "mine" ? wish.receipt : []));
  const amounts = [...shown, ...list.unlistedGifts].map(({ pledge }) => pledge?.amount.amountMinor);
  expect(amounts).toEqual([20_00, 30_00]);
});

test("trying the link where the gift already is does not use it up", async () => {
  const { phone, receipt, issue, recover, mine } = await withMarsReserved();
  const secret = (await issue(phone, receipt))!;
  expect(await recover(secret, phone)).toBe(phone);
  expect(await mine(phone)).toHaveLength(1);
  const laptop = await recover(secret);
  expect(laptop).not.toBeNull();
  expect(await recover(secret, laptop)).toBe(laptop);
});

test("a lost answer can be asked for again, by the same request only", async () => {
  const { phone, receipt, issue, recover, mine } = await withMarsReserved();
  const secret = (await issue(phone, receipt))!;
  const requestKey = randomSecret();
  await recover(secret, null, requestKey);
  // The cookie got lost with the answer, so this is a new session.
  const laptop = (await recover(secret, null, requestKey))!;
  expect(await mine(laptop)).toHaveLength(1);
  expect(await recover(secret, null, randomSecret())).toBeNull();
});

test("a private link ends after a day, and nothing of it is kept", async () => {
  const { t, phone, receipt, issue, recover } = await withMarsReserved();
  const secret = (await issue(phone, receipt))!;
  vi.setSystemTime(Date.now() + DAY - 1000);
  const used = (await issue(phone, receipt))!;
  expect(await recover(used)).not.toBeNull();
  vi.setSystemTime(Date.now() + 2000);
  expect(await recover(secret)).toBeNull();

  vi.advanceTimersByTime(DAY);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("recoveries").collect())).toEqual([]);
});

test("only whoever holds the gift gets a link, for as long as they hold it", async () => {
  const context = await withMarsReserved();
  const { links, phone, receipt, exchange, issue, recover, change } = context;
  const grandma = (await exchange(links.family))!;
  expect(await issue(grandma, receipt)).toBeNull();
  expect(await issue(randomSecret(), receipt)).toBeNull();

  const secret = (await issue(phone, receipt))!;
  await change(phone, receipt, "release");
  expect(await recover(secret)).toBeNull();
  expect(await issue(phone, receipt)).toBeNull();
});

test("a new link leaves the last few alone", async () => {
  const { phone, receipt, issue, recover } = await withMarsReserved();
  const secrets: string[] = [];
  for (let i = 0; i < 6; i++) secrets.push((await issue(phone, receipt))!);
  expect(await recover(secrets[0]!)).toBeNull();
  for (const secret of secrets.slice(1)) expect(await recover(secret)).not.toBeNull();
});

test("a closed list can be looked up through a private link, for as long as its receipts", async () => {
  const { phone, receipt, issue, recover, mine, closeList } = await withMarsReserved();
  await closeList();
  const laptop = (await recover((await issue(phone, receipt))!))!;
  expect(await mine(laptop)).toMatchObject([{ readOnly: true }]);
  vi.setSystemTime(Date.now() + 29.5 * DAY);
  const last = (await issue(phone, receipt))!;
  vi.setSystemTime(Date.now() + 0.6 * DAY);
  expect(await recover(last)).toBeNull();
});

test("a private link does not cut short what the browser could already do", async () => {
  const { links, phone, receipt, exchange, view, issue, recover } = await withMarsReserved();
  const laptop = (await exchange(links.family))!;
  expect(await recover((await issue(phone, receipt))!, laptop)).toBe(laptop);
  expect((await view(links.family, laptop))?.wishes[0]).toMatchObject({
    status: "mine",
    receipt: { optionLabel: "Mars" },
  });
});
