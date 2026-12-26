import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { announceAvailability } from "./shares.ts";

export async function addSlot(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  await ctx.db.insert("wishSlots", { wishId, commitmentId: null });
}

/** Every wish gets its one slot when it is created, so a missing slot is always a bug. */
export async function getSlot(ctx: QueryCtx, wishId: Id<"wishes">): Promise<Doc<"wishSlots">> {
  const slot = await ctx.db
    .query("wishSlots")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .unique();
  if (!slot) throw new Error("Wish has no slot");
  return slot;
}

/** Lets others choose the wish again. */
export async function freeSlot(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  commitmentId: Id<"commitments">,
): Promise<void> {
  const slot = await getSlot(ctx, wishId);
  // Emptying a slot that someone else holds would let two people buy the same gift.
  if (slot.commitmentId !== commitmentId) throw new Error("Commitment does not hold the slot");
  if (slot.fault) throw new Error("Somebody has to sort this out first");
  await ctx.db.patch("wishSlots", slot._id, { commitmentId: null });
  await announceAvailability(ctx, wishId);
}
