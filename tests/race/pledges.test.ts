import { expect, test } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import type { Receipt } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { type Guest, guestWishes, openLink, type Reply, runQuery, seedLeo } from "../backend.ts";
import { withTelescope } from "../fixtures/leo.ts";

/** T09 and PLG-01, against a real backend, for the same reason as the race for one puzzle. */

const fundOf = (guest: Guest) => guestWishes(guest.list)[1]!;
const openMany = (count: number, link: Parameters<typeof openLink>[0]) =>
  Promise.all(Array.from({ length: count }, () => openLink(link)));

/** The Worker does the same: if it can't tell what happened, it asks once more. */
async function untilKnown<T>(attempt: () => Promise<Reply<T>>): Promise<Reply<T>> {
  const reply = await attempt();
  return reply.status < 500 ? reply : attempt();
}

function pledge(guest: Guest, amount: number) {
  const { id, view } = fundOf(guest);
  const requestKey = randomSecret();
  return untilKnown(() => guest.pledge(id, amount * 100, view, requestKey));
}

async function inspect(wishId: string) {
  const { pledged, commitments } = await runQuery(internal.testing.inspectWish, {
    wishId: wishId as never,
  });
  const active = commitments.filter(({ state }) => state !== "released");
  return { pledged, sum: active.reduce((sum, { pledged = 0 }) => sum + pledged, 0) };
}

test("two people pledge €40 when €50 is missing", async () => {
  const { links } = await seedLeo(withTelescope);
  const [first, second, third] = await openMany(3, links.family);
  expect(await pledge(first!, 70)).toMatchObject({ status: 200 });

  const replies = await Promise.all([pledge(second!, 40), pledge(third!, 40)]);
  expect(replies.map(({ status }) => status).sort()).toEqual([200, 409]);
  const loser = replies[0]!.status === 409 ? second! : third!;
  expect(replies.find(({ status }) => status === 409)!.body.error!.code).toBe("too_much");
  const { body } = await loser.read();
  expect(guestWishes(body)[1]).toMatchObject({
    status: "available",
    progress: { missing: { amountMinor: 1_000 } },
  });
});

test.each([1, 2, 3])(
  "30 pledges at the same moment never add up to more than the target, round %i",
  async () => {
    const { links } = await seedLeo(withTelescope);
    const guests = await openMany(30, links.family);
    const replies = await Promise.all(guests.map((guest) => pledge(guest, 10)));

    const accepted = replies.filter(({ status }) => status === 200);
    const refused = replies.filter(({ status }) => status === 409);
    expect(accepted).toHaveLength(12);
    expect(refused).toHaveLength(18);
    expect(new Set(refused.map(({ body }) => body.error!.code))).toEqual(new Set(["too_much"]));
    const { id } = fundOf(guests[0]!);
    expect(await inspect(id)).toEqual({ pledged: 12_000, sum: 12_000 });
  },
);

test("lowering, taking back and adding pledges at once keeps the total right", async () => {
  const { links } = await seedLeo(withTelescope);
  const guests = await openMany(12, links.family);
  const holders = guests.slice(0, 6);
  const receipts: Receipt[] = [];
  for (const holder of holders) receipts.push((await pledge(holder, 20)).body.receipt!);

  const requestKeys = holders.map(() => randomSecret());
  const replies = await Promise.all([
    ...holders.map((holder, i) =>
      untilKnown(() =>
        i % 2
          ? holder.adjust(receipts[i]!, 500, requestKeys[i])
          : holder.change(receipts[i]!, "release", requestKeys[i]),
      ),
    ),
    ...guests.slice(6).map((guest) => pledge(guest, 30)),
  ]);

  expect(replies.slice(0, 6).map(({ status }) => status)).toEqual(Array(6).fill(200));
  expect(replies.filter(({ status }) => status !== 200 && status !== 409)).toEqual([]);
  const { id } = fundOf(guests[0]!);
  const { pledged, sum } = await inspect(id);
  expect(pledged).toBe(sum);
  expect(pledged).toBeLessThanOrEqual(12_000);
  const { body } = await guests[0]!.read();
  expect(guestWishes(body)[1]!.progress!.missing.amountMinor).toBe(12_000 - pledged);
});
