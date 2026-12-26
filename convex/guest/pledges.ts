import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { changeTotal, getGoal } from "../lib/pledges.ts";
import { findPledge } from "./access.ts";
import {
  amend,
  amended,
  beginChange,
  beginTaking,
  changeArgs,
  type ChangeResult,
  commit,
  conflict,
  taken,
  takeArgs,
  type TakeResult,
  unavailable,
} from "./attempts.ts";

/**
 * Promises part of a contribution. No money moves here.
 *
 * The total is in the same `wishSlots` row that decides who gets a gift, so pledges for one
 * contribution also happen one after the other, and can never add up to more than its target.
 */
export const make = internalMutation({
  args: { ...takeArgs, amountMinor: v.number() },
  handler: async (ctx, { amountMinor, ...args }): Promise<TakeResult> => {
    const begun = await beginTaking(ctx, args, amountMinor);
    if ("answer" in begun) return begun.answer;
    const { session, wish, now } = begun.attempt;
    if (wish.kind !== "contribution") return unavailable;
    if (await findPledge(ctx, session, wish._id, now)) return conflict("already_yours");
    const goal = await getGoal(ctx, wish._id);
    const isTooMuch = goal.pledged + amountMinor > goal.target.amountMinor;
    if (isTooMuch || goal.slot.fault) return conflict("too_much");
    const commitmentId = await commit(ctx, begun.attempt, goal.option, amountMinor);
    await changeTotal(ctx, goal, amountMinor);
    return taken(ctx, begun.attempt, commitmentId);
  },
});

/** Pledges more or less than before. Taking a pledge back is an ordinary release. */
export const adjust = internalMutation({
  args: { ...changeArgs, amountMinor: v.number() },
  handler: async (ctx, { amountMinor, ...args }): Promise<ChangeResult> => {
    const begun = await beginChange(ctx, args, amountMinor);
    if ("answer" in begun) return begun.answer;
    const { receipt, commitment } = begun.edit;
    if (commitment.pledged === undefined || receipt.state !== "reserved") {
      return conflict("receipt_changed");
    }
    const difference = amountMinor - commitment.pledged;
    const goal = await getGoal(ctx, commitment.wishId);
    // Nobody can chip in any more once the idea was taken back.
    const limit = receipt.withdrawn ? goal.pledged : goal.target.amountMinor;
    const isTooMuch = difference > 0 && goal.pledged + difference > limit;
    if (isTooMuch || goal.slot.fault) return conflict("too_much");
    await amend(ctx, begun.edit, { pledged: amountMinor });
    await changeTotal(ctx, goal, difference);
    return amended(ctx, begun.edit);
  },
});
