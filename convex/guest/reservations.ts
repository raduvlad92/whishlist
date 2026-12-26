import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { announceAvailability, onLink } from "../lib/shares.ts";
import { getSlot } from "../lib/slots.ts";
import { openReceipt } from "./access.ts";
import {
  beginTaking,
  commit,
  conflict,
  taken,
  takeArgs,
  type TakeResult,
  unavailable,
} from "./attempts.ts";

/**
 * The one place a gift can be taken.
 *
 * All competing attempts read and write the same `wishSlots` row, whatever link or option they
 * came through. Convex runs conflicting mutations one after the other, so every attempt after
 * the first finds the slot taken. Attempts that lose write nothing, and an attempt that wins
 * writes only to rows that belong to it or to this wish's links.
 */
export const reserve = internalMutation({
  args: { ...takeArgs, optionId: v.string() },
  handler: async (ctx, { optionId: chosen, ...args }): Promise<TakeResult> => {
    const begun = await beginTaking(ctx, args, chosen);
    if ("answer" in begun) return begun.answer;
    const { session, share, wish, selection, now } = begun.attempt;
    // Nobody can have all of what everyone can chip in for.
    if (wish.kind === "contribution") return unavailable;
    const optionId = ctx.db.normalizeId("options", chosen);
    const saved = optionId && (await ctx.db.get("options", optionId));
    // The receipt keeps what the guest saw, so it must not know more than the link does either.
    const option = onLink(share, wish.kind, saved, selection);
    if (!option) return unavailable;

    const slot = await getSlot(ctx, wish._id);
    if (slot.commitmentId) {
      const own = await openReceipt(ctx, session, slot.commitmentId, now);
      return conflict(own ? "already_yours" : "already_reserved");
    }
    // Somebody may have it, even though the slot is empty.
    if (slot.fault) return conflict("already_reserved");
    const commitmentId = await commit(ctx, begun.attempt, option);
    await ctx.db.patch("wishSlots", slot._id, { commitmentId });
    await announceAvailability(ctx, wish._id);
    return taken(ctx, begun.attempt, commitmentId);
  },
});
