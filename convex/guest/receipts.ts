import { v } from "convex/values";
import { isHeld, nextState } from "../../shared/commitments.ts";
import type { Receipt } from "../../shared/contracts.ts";
import { internalMutation, internalQuery } from "../_generated/server";
import { changeTotal, getGoal } from "../lib/pledges.ts";
import { freeSlot } from "../lib/slots.ts";
import { findSession, heldGifts, openReceipt } from "./access.ts";
import {
  amend,
  amended,
  beginChange,
  changeArgs,
  type ChangeResult,
  conflict,
} from "./attempts.ts";

/** Gifts this browser has taken on, newest first. Works even after their links were turned off. */
export const mine = internalQuery({
  args: { sessionDigest: v.string(), now: v.number() },
  handler: async (ctx, { sessionDigest, now }): Promise<Receipt[]> => {
    const session = await findSession(ctx, sessionDigest, now);
    if (!session) return [];
    return (await heldGifts(ctx, session, now)).map(({ receipt }) => receipt);
  },
});

/** Confirms, undoes or releases one gift, takes a pledge back, or puts away a cancelled one. */
export const change = internalMutation({
  args: {
    ...changeArgs,
    action: v.union(v.literal("confirm"), v.literal("undo"), v.literal("release")),
  },
  handler: async (ctx, { action, ...args }): Promise<ChangeResult> => {
    const begun = await beginChange(ctx, args, action);
    if ("answer" in begun) return begun.answer;
    const { receipt, commitment } = begun.edit;
    const { wishId, pledged } = commitment;
    const state = nextState(receipt.state, action);
    // Nobody buys a part of something. Whether it was paid is not for this app to know.
    const isPossible = pledged === undefined || action === "release";
    if (!state || !isPossible) return conflict("receipt_changed");

    // Whose it was is nobody's business any more.
    await amend(ctx, begun.edit, state === "released" ? { state, guestName: undefined } : { state });
    // Other guests see "covered" for a bought gift and a reserved one alike, so only a release is
    // news to them. Telling them about the rest would give away that something happened.
    if (state === "released" && isHeld(receipt.state)) {
      if (pledged === undefined) await freeSlot(ctx, wishId, commitment._id);
      else await changeTotal(ctx, await getGoal(ctx, wishId), -pledged);
    }
    return amended(ctx, begun.edit);
  },
});

/**
 * Leaves a name for the organiser, or takes it back. Other guests never see it, so nothing changes
 * for them. It does not count as a new version of the receipt either, because the gift is the same.
 */
export const name = internalMutation({
  args: { sessionDigest: v.string(), receiptId: v.string(), name: v.union(v.string(), v.null()) },
  handler: async (ctx, { sessionDigest, receiptId, name }): Promise<Receipt | null> => {
    const now = Date.now();
    const session = await findSession(ctx, sessionDigest, now);
    const commitmentId = ctx.db.normalizeId("commitments", receiptId);
    if (!session || !commitmentId) return null;
    const receipt = await openReceipt(ctx, session, commitmentId, now);
    if (!receipt || receipt.readOnly || !isHeld(receipt.state)) return null;
    await ctx.db.patch("commitments", commitmentId, { guestName: name ?? undefined });
    return { ...receipt, guestName: name };
  },
});
