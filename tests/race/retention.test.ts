import type { FunctionArgs } from "convex/server";
import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import {
  callService,
  guestWishes,
  openLink,
  ownerClient,
  runMutation,
  runQuery,
  seedLeo,
} from "../backend.ts";

/** That the nightly clean-up works on a real backend, and does not get in the way of guests. */

const { sweep } = internal.jobs.retention;
type Task = FunctionArgs<typeof sweep>["task"];
const DAY = 24 * 60 * 60 * 1000;

test.each<Task>([
  "closedLists",
  "guestSessions",
  "ownerSessions",
  "shareGrants",
  "receiptGrants",
  "requests",
  "markers",
  "finishedPastes",
  "abandonedPastes",
  "removals",
  "failures",
  "reports",
  "auditEvents",
])("the sweep of %s runs", async (task) => {
  await seedLeo();
  await runMutation(sweep, { task, now: Date.now(), cursor: null });
});

test("a guest is forgotten a month after the list was closed", async () => {
  const { links, listId, owner } = await seedLeo();
  const guest = await openLink(links.class);
  const { id, view, options } = guestWishes(guest.list)[0]!;
  const { body } = await guest.reserve(id, options[0]!.id, view);
  const receiptId = body.receipt!.id;
  const { sessionDigest } = guest;
  await callService(servicePaths.name, { sessionDigest, receiptId, name: "Maria" });
  const organiser = await ownerClient(owner);
  await organiser.mutation(api.owner.lists.close, { listId, archive: false });
  const name = async () => {
    const [wish] = (await organiser.query(api.coordination.gifts.review, { listId }))!;
    return wish!.taken[0]!.name;
  };
  expect(await name()).toBe("Maria");

  await runMutation(sweep, { task: "closedLists", now: Date.now() + 31 * DAY, cursor: null });
  await vi.waitFor(async () => expect(await name()).toBeNull(), { timeout: 20_000 });
});

test("guests can reserve while the markers are cleaned up", async () => {
  const { links, wish } = await seedLeo();
  const guests = await Promise.all(Array.from({ length: 20 }, () => openLink(links.class)));
  const now = Date.now() + 2 * DAY;
  const [attempts] = await Promise.all([
    Promise.all(
      guests.map((guest) => {
        const { id, view, options } = guestWishes(guest.list)[0]!;
        return guest.reserve(id, options[0]!.id, view);
      }),
    ),
    ...Array.from({ length: 5 }, () => runMutation(sweep, { task: "markers", now, cursor: null })),
  ]);
  expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
  expect(attempts.filter(({ status }) => status === 409)).toHaveLength(19);
  const { holders } = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  expect(holders).toHaveLength(1);
  // The one after the reservation is still there, so everyone's page finds out about it.
  const [first] = guests;
  const { body } = await first!.read();
  expect(body.marker).not.toBe(first!.list.marker);
});
