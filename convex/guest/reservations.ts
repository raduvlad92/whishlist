import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { copiesLeft } from "../../shared/commitments.ts";
import { onLink } from "../lib/shares.ts";
import { fillSlot, getSlot, holdersOf } from "../lib/slots.ts";
import { ownGift } from "./access.ts";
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
 * the first finds the slot taken. If several people can get it, all of them are in that row, and
 * every attempt after the last one finds it full. Attempts that lose write nothing, and an attempt that wins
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
    if (await ownGift(ctx, session, slot, now)) return conflict("already_yours");
    const isLeft = copiesLeft(wish.copies ?? 1, holdersOf(slot).length) !== 0;
    // With a fault, somebody may have it even though the slot is empty.
    if (!isLeft || slot.fault) return conflict("already_reserved");
    const commitmentId = await commit(ctx, begun.attempt, option);
    await fillSlot(ctx, slot, commitmentId);
    return taken(ctx, begun.attempt, commitmentId);
  },
});
