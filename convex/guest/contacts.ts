import { v } from "convex/values";
import { isHeld } from "../../shared/commitments.ts";
import type {
  MailCode,
  MailReply,
  MailRequest,
  MailState,
  Receipt,
} from "../../shared/contracts.ts";
import { newReference } from "../../shared/mail.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  type ActionCtx,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { findContact, forgetContact, REMINDER_AFTER } from "../lib/contacts.ts";
import { language } from "../lib/validators.ts";
import { attemptDelivery, hasRoom, queue, requestsBy } from "../mail/outbox.ts";
import { mailSettings, recipientOf, sealAddress, unsealAddress } from "../mail/settings.ts";
import { openOwn } from "./access.ts";

/** What guests can do about emails for a gift. Nobody ever has to leave an address. */

/** They are waiting, so it is sent at once. This is for when something breaks off before that. */
const JUST_IN_CASE = 15_000;

type Holder = { sessionDigest: string; receiptId: string };
const holder = { sessionDigest: v.string(), receiptId: v.string() };
const asking = { ...holder, language, requestKey: v.string(), isFull: v.boolean() };
type Refusal = MailCode | "unavailable";
type Asked = { mailId: Id<"outbox"> } | { refusal: Refusal };
const refused = (refusal: Refusal) => ({ refusal });

/** Carries out what the guest wants, and says what became of it. */
export async function changeMail(
  ctx: ActionCtx,
  whose: Holder,
  request: MailRequest,
): Promise<MailReply | Refusal> {
  let mailId: Id<"outbox"> | null = null;
  if (request.action === "remind") {
    await ctx.runMutation(internal.guest.contacts.remind, { ...whose, on: request.on });
  } else if (request.action === "forget") {
    await ctx.runMutation(internal.guest.contacts.forget, whose);
  } else {
    const { language, requestKey } = request;
    const { isFull } = await ctx.runQuery(internal.mail.outbox.today, {});
    const args = { ...whose, language, requestKey, isFull };
    const asked: Asked =
      request.action === "send"
        ? await ctx.runMutation(internal.guest.contacts.send, args)
        : await ctx.runMutation(internal.guest.contacts.leave, {
            ...args,
            remind: request.remind,
            sealed: await sealAddress(request.address),
            recipient: await recipientOf(request.address),
          });
    if ("refusal" in asked) return asked.refusal;
    ({ mailId } = asked);
    await attemptDelivery(ctx, { id: mailId, attempt: 0 });
  }
  const now = Date.now();
  const reply = await ctx.runQuery(internal.guest.contacts.answer, { ...whose, mailId, now });
  return reply ?? "unavailable";
}

export const answer = internalQuery({
  args: { ...holder, mailId: v.union(v.id("outbox"), v.null()), now: v.number() },
  handler: async (ctx, { mailId, now, ...whose }): Promise<MailReply | null> => {
    const held = await openOwn(ctx, whose, now);
    if (!held) return null;
    const mail = mailId && (await ctx.db.get("outbox", mailId));
    return { receipt: held.receipt, state: mail && stateOf(mail) };
  },
});

/** It is dropped if they let go of the gift in another window. Then nothing arrives either. */
const stateOf = ({ state }: Doc<"outbox">): MailState => (state === "dropped" ? "failed" : state);

/** Leaves an address and asks for a link to it. It replaces the one that was there before. */
export const leave = internalMutation({
  args: { ...asking, sealed: v.string(), recipient: v.string(), remind: v.boolean() },
  handler: async (ctx, { sealed, recipient, remind, ...args }): Promise<Asked> => {
    const now = Date.now();
    const begun = await beginAsking(ctx, args, recipient, now);
    if ("asked" in begun) return begun.asked;
    const { commitmentId, receipt, from } = begun;
    await forgetContact(ctx, commitmentId);
    const contactId = await ctx.db.insert("contacts", {
      commitmentId,
      sealed,
      reference: newReference(),
      language: args.language,
      remindAt: null,
      usedAt: now,
    });
    if (remind && receipt.mail.canRemind) await planReminder(ctx, contactId, now);
    const contact = (await ctx.db.get("contacts", contactId))!;
    return {
      mailId: await queue(ctx, { kind: "link", contact, recipient, from, delay: JUST_IN_CASE }),
    };
  },
});

/** Asks for another link, to the address that they left. */
export const send = internalMutation({
  args: asking,
  handler: async (ctx, args): Promise<Asked> => {
    const now = Date.now();
    const commitmentId = ctx.db.normalizeId("commitments", args.receiptId);
    const contact = commitmentId && (await findContact(ctx, commitmentId));
    const address = contact && (await unsealAddress(contact.sealed));
    if (!address) return refused("unavailable");
    const recipient = await recipientOf(address);
    const begun = await beginAsking(ctx, args, recipient, now);
    if ("asked" in begun) return begun.asked;
    const { from } = begun;
    await ctx.db.patch("contacts", contact._id, { language: args.language, usedAt: now });
    return {
      mailId: await queue(ctx, { kind: "link", contact, recipient, from, delay: JUST_IN_CASE }),
    };
  },
});

type Beginning = {
  commitmentId: Id<"commitments">;
  receipt: Receipt;
  from: { sessionId: Id<"guestSessions">; requestKey: string };
};

/** Checks everything that does not depend on whether we knew the address before. */
async function beginAsking(
  ctx: MutationCtx,
  { requestKey, isFull, ...whose }: Holder & { requestKey: string; isFull: boolean },
  recipient: string,
  now: number,
): Promise<{ asked: Asked } | Beginning> {
  const held = await openOwn(ctx, whose, now);
  if (!held || !isHeld(held.receipt.state)) return { asked: refused("unavailable") };
  const { session, commitmentId, receipt } = held;
  const requests = await requestsBy(ctx, session._id);
  // They ask again because the first answer got lost.
  const same = requests.mails.find((mail) => mail.requestKey === requestKey);
  if (same) return { asked: { mailId: same._id } };
  if (!mailSettings()) return { asked: refused("mail_paused") };
  if (isFull || !requests.hasRoom || !(await hasRoom(ctx, recipient))) {
    return { asked: refused("too_many_mails") };
  }
  return { commitmentId, receipt, from: { sessionId: session._id, requestKey } };
}

async function planReminder(ctx: MutationCtx, contactId: Id<"contacts">, now: number) {
  const remindAt = now + REMINDER_AFTER;
  await ctx.db.patch("contacts", contactId, { remindAt });
  const args = { contactId, remindAt };
  await ctx.scheduler.runAt(remindAt, internal.guest.contacts.sendReminder, args);
}

/** Asks for the one reminder, or changes their mind about it. */
export const remind = internalMutation({
  args: { ...holder, on: v.boolean() },
  handler: async (ctx, { on, ...whose }): Promise<null> => {
    const now = Date.now();
    const held = await openOwn(ctx, whose, now);
    const contact = held && (await findContact(ctx, held.commitmentId));
    if (!contact) return null;
    if (on && held.receipt.mail.canRemind) await planReminder(ctx, contact._id, now);
    // One that was sent can't be taken back, and there is no second one.
    const isPlanned = contact.remindAt !== null && contact.remindAt > now;
    if (!on && isPlanned) await ctx.db.patch("contacts", contact._id, { remindAt: null });
    return null;
  },
});

export const sendReminder = internalMutation({
  args: { contactId: v.id("contacts"), remindAt: v.number() },
  handler: async (ctx, { contactId, remindAt }): Promise<void> => {
    const contact = await ctx.db.get("contacts", contactId);
    // They changed their mind, and maybe changed it back since.
    if (contact?.remindAt !== remindAt) return;
    const address = await unsealAddress(contact.sealed);
    if (!address) return;
    const recipient = await recipientOf(address);
    await queue(ctx, { kind: "reminder", contact, recipient, from: null, delay: 0 });
  },
});

export const forget = internalMutation({
  args: holder,
  handler: async (ctx, whose): Promise<null> => {
    const held = await openOwn(ctx, whose, Date.now());
    if (held) await forgetContact(ctx, held.commitmentId);
    return null;
  },
});

/**
 * For somebody without the gift, who knows the address that was left with it and the reference from
 * our email. All it can do is send something to that address or delete it. It never says whether
 * it did.
 */
export const ask = internalMutation({
  args: {
    address: v.string(),
    reference: v.string(),
    action: v.union(v.literal("send"), v.literal("forget")),
    isFull: v.boolean(),
  },
  handler: async (ctx, { address, reference, action, isFull }): Promise<null> => {
    const contact = await findByReference(ctx, reference, address);
    if (!contact) return null;
    if (action === "forget") {
      await ctx.db.delete("contacts", contact._id);
      return null;
    }
    const recipient = await recipientOf(address);
    if (isFull || !(await hasRoom(ctx, recipient))) return null;
    await ctx.db.patch("contacts", contact._id, { usedAt: Date.now() });
    await queue(ctx, { kind: "link", contact, recipient, from: null, delay: 0 });
    return null;
  },
});

async function findByReference(ctx: MutationCtx, reference: string, address: string) {
  const contacts = await ctx.db
    .query("contacts")
    .withIndex("by_reference", (q) => q.eq("reference", reference))
    .collect();
  for (const contact of contacts) {
    if ((await unsealAddress(contact.sealed)) === address) return contact;
  }
  return null;
}
