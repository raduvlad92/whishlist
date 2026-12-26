import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import { deleteAccount, guestWishes, openLink, runQuery, seedLeo } from "../backend.ts";

/** That a real backend checks the sign-in, and that nothing slips through while access ends. */

test.each([0, 5, 20])(
  "guests reserve while an account is deleted, which starts after %i ms",
  async (headStart) => {
    const { links, wish, owner } = await seedLeo();
    const guests = await Promise.all(Array.from({ length: 10 }, () => openLink(links.family)));
    const reserving = Promise.all(
      guests.map((guest) => {
        const { id, view, options } = guestWishes(guest.list)[0]!;
        return guest.reserve(id, options[0]!.id, view);
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, headStart));
    const [replies, isDeleted] = await Promise.all([reserving, deleteAccount(owner)]);
    expect(isDeleted).toBe(true);
    expect(replies.filter(({ status }) => ![200, 404, 409].includes(status))).toEqual([]);
    for (const guest of guests) expect((await guest.read()).status).toBe(404);

    await vi.waitFor(
      async () => {
        const left = await runQuery(internal.testing.inspectWish, { wishId: wish.id });
        expect(left).toEqual({ holders: [], pledged: 0, commitments: [] });
      },
      { timeout: 20_000, interval: 200 },
    );
  },
);
