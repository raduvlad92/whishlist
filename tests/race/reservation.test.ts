import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { guestWishes, openLink, ownerClient, runQuery, seedLeo } from "../backend.ts";
import { leo } from "../fixtures/leo.ts";

/** T05 and RSV-01, against a real backend. A mock cannot show how conflicting writes behave. */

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

// Whether a shared row shows up here depends on timing. The function test "a reservation updates
// no row that another gift's reservation would also update" checks the rule itself.
test("100 guests who pick different gifts at the same moment all succeed", async () => {
  const [puzzle] = leo.wishes;
  const options = puzzle!.options.slice(0, 1);
  const wishes = Array.from({ length: 100 }, (_, i) => ({ ...puzzle!, title: `Puzzle ${i}`, options }));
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

test("a reservation is invisible to the owner and to Leo", async () => {
  const { listId, links, owner } = await seedLeo();
  const client = await ownerClient(owner);
  const recipient = await openLink(links.leo);
  const guest = await openLink(links.class);
  const observe = async () =>
    JSON.stringify([await client.query(api.owner.lists.get, { listId }), await recipient.read()]);

  const before = await observe();
  const { id, view, options } = guestWishes(guest.list)[0]!;
  expect((await guest.reserve(id, options[1]!.id, view)).status).toBe(200);

  expect(await observe()).toBe(before);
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
