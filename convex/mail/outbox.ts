import { v } from "convex/values";
import { sha256 } from "../../shared/crypto.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  type ActionCtx,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { findGift } from "../guest/access.ts";
import { addLink } from "../guest/recovery.ts";
import { isWorthReminding } from "../lib/contacts.ts";
import { type Letter, type LetterKind, writeLetter } from "./letters.ts";
import { deliver } from "./resend.ts";
import { mailSettings, secretOf, unsealAddress } from "./settings.ts";

/**
 * Every email is first a row in `outbox`, written together with whatever it is about. So it is
 * never sent for something that did not happen, and never lost because sending failed. The row does
 * not say to whom or what, only which contact it is for.
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
/**
 * How long to wait after each attempt. All of them are over within 16 hours. Resend recognises an
 * email that it already has for 24 hours, and after that we could be sending it twice.
 */
const WAITS = [1, 10, 60, 4 * 60, 10 * 60].map((minutes) => minutes * MINUTE);

/** Without paying, Resend sends 100 a day. */
export const PER_DAY = 90;
/** Whoever can't get at their gift matters more than a reminder. */
const REMINDERS_PER_DAY = 70;
const PER_ADDRESS = 5;
const PER_BROWSER = 10;

const aDayAgo = () => Date.now() - DAY;

/** How many emails there were in the last 24 hours. Stops counting at `most`. */
export async function countRecent(ctx: QueryCtx, most: number): Promise<number> {
  const recent = await ctx.db
    .query("outbox")
    .withIndex("by_creation_time", (q) => q.gt("_creationTime", aDayAgo()))
    .take(most);
  return recent.length;
}

/**
 * Asked before a transaction and not inside of it. There, every email would be in the way of every
 * other one, and with many at once some would fail. That way there can be a few more than we
 * wanted, which is why our limits are below what Resend allows.
 */
export const today = internalQuery({
  args: {},
  handler: async (ctx): Promise<{ isFull: boolean; isCrowded: boolean }> => {
    const count = await countRecent(ctx, PER_DAY);
    return { isFull: count >= PER_DAY, isCrowded: count >= REMINDERS_PER_DAY };
  },
});

/** Whether this address has not had too many yet. */
export async function hasRoom(ctx: QueryCtx, recipient: string): Promise<boolean> {
  const toThem = await ctx.db
    .query("outbox")
    .withIndex("by_recipient", (q) => q.eq("recipient", recipient).gt("_creationTime", aDayAgo()))
    .take(PER_ADDRESS);
  return toThem.length < PER_ADDRESS;
}

/** What this browser asked for in the last 24 hours. */
export async function requestsBy(ctx: QueryCtx, sessionId: Id<"guestSessions">) {
  const mails = await ctx.db
    .query("outbox")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId).gt("_creationTime", aDayAgo()))
    .take(PER_BROWSER);
  return { mails, hasRoom: mails.length < PER_BROWSER };
}

type Order = {
  kind: LetterKind;
  contact: Doc<"contacts">;
  recipient: string;
  /** Whose browser asked for it, and with which request. */
  from: { sessionId: Id<"guestSessions">; requestKey: string } | null;
  /** When the first attempt starts by itself. */
  delay: number;
};

export async function queue(ctx: MutationCtx, order: Order): Promise<Id<"outbox">> {
  const { kind, contact, recipient, from, delay } = order;
  const id = await ctx.db.insert("outbox", {
    kind,
    contactId: contact._id,
    commitmentId: contact.commitmentId,
    recipient,
    sessionId: from?.sessionId ?? null,
    requestKey: from?.requestKey ?? null,
    state: "waiting",
    attempts: 0,
    problem: null,
  });
  await ctx.scheduler.runAfter(delay, internal.mail.outbox.send, { id, attempt: 0 });
  return id;
}

/** Makes one attempt. Does nothing if that attempt was already made, or none is needed any more. */
export async function attemptDelivery(
  ctx: ActionCtx,
  { id, attempt }: { id: Id<"outbox">; attempt: number },
): Promise<void> {
  const secret = await secretOf(id);
  const digest = await sha256(secret);
  const { isCrowded } = await ctx.runQuery(internal.mail.outbox.today, {});
  const args = { id, attempt, digest, isCrowded };
  const letter = await ctx.runMutation(internal.mail.outbox.begin, args);
  const settings = mailSettings();
  const to = letter && (await unsealAddress(letter.sealed));
  if (!letter || !settings || !to) return;
  const message = { to, key: id, ...writeLetter(settings.app, { ...letter, secret }) };
  await ctx.runMutation(internal.mail.outbox.finish, { id, ...(await deliver(settings, message)) });
}

export const send = internalAction({
  args: { id: v.id("outbox"), attempt: v.number() },
  handler: (ctx, args): Promise<void> => attemptDelivery(ctx, args),
});

/**
 * Decides whether to try, right before every attempt, because a lot can have changed since. The
 * next attempt is planned here already. Should this one break off half-way, that one still comes.
 */
export const begin = internalMutation({
  args: { id: v.id("outbox"), attempt: v.number(), digest: v.string(), isCrowded: v.boolean() },
  handler: async (
    ctx,
    { id, attempt, digest, isCrowded },
  ): Promise<(Omit<Letter, "secret"> & { sealed: string }) | null> => {
    const now = Date.now();
    const mail = await ctx.db.get("outbox", id);
    if (mail?.state !== "waiting" || mail.attempts !== attempt) return null;
    const contact = await ctx.db.get("contacts", mail.contactId);
    const gift = contact && (await findGift(ctx, contact.commitmentId, now));
    const { kind } = mail;
    // A cancelled gift can still be opened, because that is how its guest finds out.
    const isWanted =
      gift &&
      (kind === "reminder" ? isWorthReminding(gift, now) : gift.commitment.state !== "released");
    if (!isWanted) {
      await ctx.db.patch("outbox", id, { state: "dropped" });
      return null;
    }
    if (attempt > WAITS.length) {
      await ctx.db.patch("outbox", id, { state: "failed" });
      return null;
    }

    const next = { id, attempt: attempt + 1 };
    await ctx.scheduler.runAfter(WAITS[attempt] ?? MINUTE, internal.mail.outbox.send, next);
    const isHeldBack = mailSettings() === null || (kind === "reminder" && isCrowded);
    const problem = isHeldBack ? "held_back" : "no_answer";
    await ctx.db.patch("outbox", id, { attempts: attempt + 1, problem });
    if (isHeldBack) return null;
    await addLink(ctx, contact.commitmentId, digest, now);
    const { sealed, reference, language } = contact;
    return { kind, sealed, reference, language, chosenAt: gift.commitment._creationTime };
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("outbox"),
    outcome: v.union(v.literal("sent"), v.literal("refused"), v.literal("later")),
    problem: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { id, outcome, problem }): Promise<void> => {
    if (problem) console.error(JSON.stringify({ event: "mail_not_sent", id, outcome, problem }));
    const state = { sent: "sent", refused: "failed", later: "waiting" } as const;
    await ctx.db.patch("outbox", id, { state: state[outcome], problem });
  },
});
