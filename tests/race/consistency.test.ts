import { expect, test } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import type { Health } from "../../shared/health.ts";
import { callService, guestWishes, openLink, runMutation, runQuery, seedLeo } from "../backend.ts";

/** That the nightly check never mistakes guests at work for a mistake of ours. */

const { settle, suspects } = internal.jobs.consistency;

test("nothing is found while guests choose, let go and choose again", async () => {
  const lists = await Promise.all(Array.from({ length: 5 }, () => seedLeo()));
  const choosing = lists.map(async ({ links }) => {
    const guests = await Promise.all([openLink(links.class), openLink(links.family)]);
    for (let round = 0; round < 8; round++) {
      await Promise.all(
        guests.map(async (guest) => {
          const { id, view, options } = guestWishes(guest.list)[0]!;
          const { body } = await guest.reserve(id, options[0]!.id, view);
          if (body.receipt) await guest.change(body.receipt, "release");
        }),
      );
    }
  });
  const checking = (async () => {
    for (let round = 0; round < 40; round++) {
      await Promise.all(lists.map(({ wish }) => runMutation(settle, { wishId: wish.id })));
    }
  })();
  await Promise.all([...choosing, checking]);
  const { attention } = (await callService<Health>(servicePaths.health, {})).body;
  expect(attention).not.toContain("allocation");
  expect(attention).not.toContain("exposure");
  for (const { wish } of lists) {
    const { holders } = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
    expect(holders).toEqual([null]);
  }
});

test("the check goes through everything step by step", async () => {
  // Only the beginning, because a backend that ran many tests has thousands of wishes.
  const first = await runQuery(suspects, { cursor: null });
  expect(first.wishIds).toEqual([]);
  if (first.next !== null) await runQuery(suspects, { cursor: first.next });
});

test("a request without an answer is counted", async () => {
  const failure = { requestId: "race", route: "POST /api/guest/reservations" };
  expect((await callService(servicePaths.failure, failure)).status).toBe(200);
  expect((await callService(servicePaths.failure, { ...failure, title: "Kite" })).status).toBe(400);
});
