import { v } from "convex/values";
import { isHeld } from "../../shared/commitments.ts";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { happened } from "../lib/happened.ts";
import { findGift, findSession, openOwn, openReceipt, RECEIPT_GRANT_LIFETIME } from "./access.ts";
import { type Entry, enter, visitor } from "./sessions.ts";

/**
 * Private links: the way back to a gift from another browser, or after clearing this one's data.
 * Nothing else proves that a gift is someone's own, least of all the link to the list.
 */

const LIFETIME = 24 * 60 * 60 * 1000;
/** Asking again must not break a link that is already on its way to somebody. */
const MAX_LINKS = 5;

/** Makes a link for whoever holds the gift. The Worker keeps the secret and sends its digest. */
export const issue = internalMutation({
  args: { sessionDigest: v.string(), receiptId: v.string(), secretDigest: v.string() },
  handler: async (ctx, { secretDigest, ...whose }): Promise<{ expiresAt: number } | null> => {
    const now = Date.now();
    const held = await openOwn(ctx, whose, now);
    if (!held || !isHeld(held.receipt.state)) return null;
    return { expiresAt: await addLink(ctx, held.commitmentId, secretDigest, now) };
  },
});

/**
 * Lets a secret open a gift for a day. If it could before, the day starts again: either the Worker
 * got no answer and asks a second time, or an email is sent for the second time.
 */
export async function addLink(
  ctx: MutationCtx,
  commitmentId: Id<"commitments">,
  digest: string,
  now: number,
): Promise<number> {
  const expiresAt = now + LIFETIME;
  const earlier = await ctx.db
    .query("recoveries")
    .withIndex("by_commitment", (q) => q.eq("commitmentId", commitmentId))
    .take(MAX_LINKS);
  let id = earlier.find((link) => link.digest === digest)?._id;
  if (id) await ctx.db.patch("recoveries", id, { expiresAt });
  else {
    const [oldest] = earlier;
    if (oldest && earlier.length === MAX_LINKS) await ctx.db.delete("recoveries", oldest._id);
    id = await ctx.db.insert("recoveries", { commitmentId, digest, expiresAt, usedBy: null });
  }
  await ctx.scheduler.runAt(expiresAt, internal.guest.recovery.purge, { id });
  return expiresAt;
}

/**
 * Trades the secret of a private link for permission to manage its gift, once. The link says
 * nothing about anything else that the same guest chose.
 */
export const recover = internalMutation({
  args: { secretDigest: v.string(), requestKey: v.string(), ...visitor },
  handler: async (ctx, { secretDigest, requestKey, ...browser }): Promise<Entry | null> => {
    const now = Date.now();
    const link = await ctx.db
      .query("recoveries")
      .withIndex("by_digest", (q) => q.eq("digest", secretDigest))
      .unique();
    if (!link || link.expiresAt <= now) return null;
    const { commitmentId } = link;
    const gift = await findGift(ctx, commitmentId, now);
    // A cancelled one still opens, because that is how its guest finds out.
    if (!gift || gift.commitment.state === "released") return null;

    const { sessionDigest } = browser;
    const session = sessionDigest && (await findSession(ctx, sessionDigest, now));
    // Trying the link where the gift already is does not use it up.
    const isHere = session && (await openReceipt(ctx, session, commitmentId, now)) !== null;
    if (!isHere && link.usedBy !== null && link.usedBy !== requestKey) return null;

    const expiresAt = now + RECEIPT_GRANT_LIFETIME;
    const { sessionId, entry } = await enter(ctx, browser, expiresAt, now);
    if (isHere) return entry;
    await ctx.db.patch("recoveries", link._id, { usedBy: requestKey });
    const expired = await ctx.db
      .query("receiptGrants")
      .withIndex("by_session_and_commitment", (q) =>
        q.eq("sessionId", sessionId).eq("commitmentId", commitmentId),
      )
      .unique();
    if (expired) await ctx.db.delete("receiptGrants", expired._id);
    const { wishId } = gift.commitment;
    await ctx.db.insert("receiptGrants", { sessionId, commitmentId, wishId, expiresAt });
    if (gift.list) await happened(ctx, "recovered", gift.list._id);
    return entry;
  },
});

export const purge = internalMutation({
  args: { id: v.id("recoveries") },
  handler: async (ctx, { id }): Promise<void> => {
    const link = await ctx.db.get("recoveries", id);
    if (link && link.expiresAt <= Date.now()) await ctx.db.delete("recoveries", id);
  },
});
