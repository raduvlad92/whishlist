import type { Progress } from "../../shared/contracts.ts";
import type { Price } from "../../shared/money.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { announceAvailability } from "./shares.ts";
import { getSlot } from "./slots.ts";
import { optionsOf } from "./wishes.ts";

/** Where a contribution stands. */
export type Goal = {
  slot: Doc<"wishSlots">;
  /** A contribution has only this one, and its price is the target. */
  option: Doc<"options">;
  target: Price;
  /** By everyone together, in the target's minor units. */
  pledged: number;
};

export async function getGoal(ctx: QueryCtx, wishId: Id<"wishes">): Promise<Goal> {
  const [option] = await optionsOf(ctx, wishId);
  if (!option?.price) throw new Error("Contribution has no target");
  const slot = await getSlot(ctx, wishId);
  return { slot, option, target: option.price, pledged: slot.pledged ?? 0 };
}

export const progressOf = ({ target, pledged }: Goal): Progress => ({
  target,
  missing: { ...target, amountMinor: target.amountMinor - pledged },
});

/** Adds a pledge to the total, or takes something away from it. */
export async function changeTotal(
  ctx: MutationCtx,
  { slot, target, pledged }: Goal,
  difference: number,
): Promise<void> {
  if (slot.fault) throw new Error("Somebody has to sort this out first");
  const total = pledged + difference;
  // Whoever calls this has checked it before, so this would be a bug and not a guest's mistake.
  if (total < 0 || total > target.amountMinor) throw new Error("Pledges do not add up");
  await ctx.db.patch("wishSlots", slot._id, { pledged: total });
  await announceAvailability(ctx, slot.wishId);
}
