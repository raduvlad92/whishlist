import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import {
  type Guest,
  guestWishes,
  openLink,
  ownerClient,
  recover,
  runQuery,
  seedLeo,
} from "../backend.ts";
import { leo, withSocks } from "../fixtures/leo.ts";

/** T05 and RSV-01, against a real backend. A mock cannot show how conflicting writes behave. */

const wishView = (guest: Guest) => guestWishes(guest.list)[0]!.view;
const tally = (codes: string[]) =>
  Object.fromEntries([...new Set(codes)].map((code) => [code, codes.filter((c) => c === code).length]));

test.each([1, 2, 3, 4, 5])(
  "50 guests race for one puzzle through two links, round %i",
  async () => {
    const { links, wish } = await seedLeo();
    const guests = await Promise.all(
      Array.from({ length: 50 }, (_, i) => openLink(i % 2 ? links.class : links.family)),
    );
    const attempts = await Promise.all(
      guests.map((guest, i) => {
        const { id, view, options } = guestWishes(guest.list)[0]!;
        return guest.reserve(id, options[i % options.length]!.id, view);
      }),
    );

    const outcomes = attempts.map(({ status, body }) => `${status} ${body.error?.code ?? "reserved"}`);
    expect(tally(outcomes)).toEqual({ "200 reserved": 1, "409 already_reserved": 49 });

    const truth = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
    const winner = attempts.find(({ status }) => status === 200)!.body.receipt!;
    expect(truth.holders).toEqual([winner.id]);
    expect(truth.commitments).toHaveLength(1);

    const views = await Promise.all(guests.map((guest) => guest.read()));
    const statuses = views.map(({ body }) => guestWishes(body)[0]!.status);
    expect(tally(statuses)).toEqual({ mine: 1, covered: 49 });
  },
);

test.each([1, 2, 3])("50 guests race for the 3 that can be had, round %i", async () => {
  const { links, wish } = await seedLeo(withSocks(3));
  const guests = await Promise.all(
    Array.from({ length: 50 }, (_, i) => openLink(i % 2 ? links.class : links.family)),
  );
  const attempts = await Promise.all(
    guests.map((guest) => {
      const { id, view, options } = guestWishes(guest.list)[0]!;
      return guest.reserve(id, options[0]!.id, view);
    }),
  );
  const outcomes = attempts.map(({ status, body }) => `${status} ${body.error?.code ?? "reserved"}`);
  expect(tally(outcomes)).toEqual({ "200 reserved": 3, "409 already_reserved": 47 });
  const truth = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  const winners = attempts.flatMap(({ body }) => body.receipt?.id ?? []);
  expect([...truth.holders].sort()).toEqual([...winners].sort());
  const views = await Promise.all(guests.map((guest) => guest.read()));
  const statuses = views.map(({ body }) => guestWishes(body)[0]!.status);
  expect(tally(statuses)).toEqual({ mine: 3, covered: 47 });
});

test("the same request sent ten times at once is one reservation", async () => {
  const { links, wish } = await seedLeo();
  const guest = await openLink(links.family);
  const { id, view, options } = guestWishes(guest.list)[0]!;
  const key = randomSecret();

  const attempts = await Promise.all(
    Array.from({ length: 10 }, () => guest.reserve(id, options[0]!.id, view, key)),
  );

  expect(attempts.map(({ status }) => status)).toEqual(Array(10).fill(200));
  expect(new Set(attempts.map(({ body }) => body.receipt!.id)).size).toBe(1);
  const truth = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  expect(truth.commitments).toHaveLength(1);
});

test("a gift released while 30 others want it ends up with one holder at most", async () => {
  const { links, wish } = await seedLeo();
  const holder = await openLink(links.class);
  const first = guestWishes(holder.list)[0]!;
  const { body } = await holder.reserve(first.id, first.options[0]!.id, first.view);
  const rivals = await Promise.all(Array.from({ length: 30 }, () => openLink(links.family)));

  const [release, ...attempts] = await Promise.all([
    holder.change(body.receipt!, "release"),
    ...rivals.map((rival) => rival.reserve(first.id, first.options[1]!.id, wishView(rival))),
  ]);

  expect(release.body.receipt).toMatchObject({ state: "released" });
  const winners = attempts.filter(({ status }) => status === 200);
  expect(winners.length).toBeLessThanOrEqual(1);
  expect(attempts.filter(({ status }) => status !== 200 && status !== 409)).toEqual([]);
  const truth = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
  expect(truth.holders).toEqual([winners[0]?.body.receipt?.id ?? null]);
  const active = truth.commitments.filter(({ state }) => state !== "released");
  expect(active.map(({ _id }) => _id)).toEqual(winners.map(({ body }) => body.receipt!.id));
});

// Whether a shared row shows up here depends on timing. The function test "a reservation updates
// no row that another gift's reservation would also update" checks the rule itself.
test("100 guests who pick different gifts at the same moment all succeed", async () => {
  const [puzzle] = leo.wishes;
  const moon = { ...puzzle!, kind: "exact" as const, options: puzzle!.options.slice(0, 1) };
  const wishes = Array.from({ length: 100 }, (_, i) => ({ ...moon, title: `Puzzle ${i}` }));
  const { links } = await seedLeo({ wishes });
  const guests = await Promise.all(
    wishes.map((_, i) => openLink(i % 2 ? links.class : links.family)),
  );

  const attempts = await Promise.all(
    guests.map((guest, i) => {
      const { id, view, options } = guestWishes(guest.list)[i]!;
      return guest.reserve(id, options[0]!.id, view);
    }),
  );

  const refused = attempts.filter(({ status }) => status !== 200);
  expect(refused).toEqual([]);

  // Everyone who loaded the list earlier now has an outdated marker.
  const seen = new Set(guests.map(({ list }) => list.marker));
  const { body } = await guests[0]!.read();
  expect(seen).not.toContain(body.marker);
  expect(guestWishes(body).filter(({ status }) => status === "available")).toEqual([]);
}, 180_000);

test("nothing a guest does is visible to the owner or to Leo", async () => {
  const { listId, links, owner } = await seedLeo();
  const client = await ownerClient(owner);
  const recipient = await openLink(links.leo);
  const guest = await openLink(links.class);
  const observe = async () =>
    JSON.stringify([await client.query(api.owner.lists.get, { listId }), await recipient.read()]);

  const before = await observe();
  const { id, view, options } = guestWishes(guest.list)[0]!;
  let { body } = await guest.reserve(id, options[1]!.id, view);
  expect(await observe()).toBe(before);
  for (const action of ["confirm", "undo", "release"] as const) {
    ({ body } = await guest.change(body.receipt!, action));
    expect(body.receipt).toBeDefined();
    expect(await observe()).toBe(before);
  }
});

test("only the list's own signed-in owner can read it", async () => {
  const { listId, owner } = await seedLeo();
  const { owner: stranger } = await seedLeo();
  const read = async (subject: string) =>
    (await ownerClient(subject)).query(api.owner.lists.get, { listId });

  expect(await read(owner)).toMatchObject({ title: leo.title });
  expect(await read(stranger)).toBeNull();
  await expect(read("never-signed-up")).rejects.toThrow();
});

test("a private link used by ten browsers at once lets in one of them", async () => {
  const { links } = await seedLeo();
  const guest = await openLink(links.family);
  const { id, view, options } = guestWishes(guest.list)[0]!;
  const { body } = await guest.reserve(id, options[0]!.id, view);
  const secret = await guest.issue(body.receipt!);
  const attempts = await Promise.all(Array.from({ length: 10 }, () => recover(secret)));
  expect(tally(attempts.map(({ status }) => `${status}`))).toEqual({ "200": 1, "404": 9 });
});

// The request of the guest takes a little longer, so with these delays each of them wins sometimes.
test.each([0, 1, 2, 3, 4, 5, 10])(
  "an organiser cancels a gift %i ms after its guest marks it as bought",
  async (headStart) => {
    const { links, wish, listId, owner } = await seedLeo();
    const guest = await openLink(links.class);
    const { id, view, options } = guestWishes(guest.list)[0]!;
    const { body } = await guest.reserve(id, options[0]!.id, view);
    const receipt = body.receipt!;
    const organiser = await ownerClient(owner);
    const { gifts } = api.coordination;
    const args = { commitmentId: receipt.id, revision: receipt.revision };

    const confirming = guest.change(receipt, "confirm");
    await new Promise((resolve) => setTimeout(resolve, headStart));
    const cancelling = organiser.mutation(gifts.cancel, args).then(
      () => true,
      () => false,
    );
    const [cancelled, confirmed] = await Promise.all([cancelling, confirming]);

    // Exactly one of them, whoever was first. A gift that was bought is never given away.
    expect(cancelled).toBe(confirmed.status !== 200);
    const truth = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
    expect(truth.holders).toEqual([cancelled ? null : receipt.id]);
    const [seen] = (await organiser.query(gifts.review, { listId }))!;
    expect(seen!.taken.map(({ state }) => state)).toEqual(cancelled ? [] : ["bought"]);
  },
);
