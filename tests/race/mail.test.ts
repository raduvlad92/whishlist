import { expect, test } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import { type MailReply, servicePaths } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { callService, guestWishes, mailsTo, openLink, runMutation, seedLeo } from "../backend.ts";

test("20 guests who ask for an email at once all get one", async () => {
  await runMutation(internal.testing.forgetOldMails, {});
  const guests = await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const { links } = await seedLeo();
      const guest = await openLink(links.class);
      const { id, view, options } = guestWishes(guest.list)[0]!;
      const { body } = await guest.reserve(id, options[0]!.id, view);
      const address = `${i}-${randomSecret().slice(0, 8)}@example.com`.toLowerCase();
      return { sessionDigest: guest.sessionDigest, receiptId: body.receipt!.id, address };
    }),
  );
  const replies = await Promise.all(
    guests.map(({ address, ...whose }) => {
      const wanted = { action: "leave", address, remind: true, language: "en" };
      const request = { ...wanted, requestKey: randomSecret() };
      return callService<MailReply>(servicePaths.mail, { ...whose, request });
    }),
  );
  expect(replies.map(({ body }) => body.state)).toEqual(guests.map(() => "sent"));
  for (const { address } of guests) expect(await mailsTo(address)).toHaveLength(1);
});
