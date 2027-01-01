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

/** Everybody who has one. Only an idea that several people can get ever has more than one. */
export const holdersOf = ({ commitmentId, others = [] }: Doc<"wishSlots">): Id<"commitments">[] =>
  commitmentId ? [commitmentId, ...others] : others;

/** Gives one to somebody. Whoever calls this has checked that there is one left. */
export async function fillSlot(
  ctx: MutationCtx,
  slot: Doc<"wishSlots">,
  commitmentId: Id<"commitments">,
): Promise<void> {
  await keepHolders(ctx, slot, [...holdersOf(slot), commitmentId]);
}

async function keepHolders(
  ctx: MutationCtx,
  slot: Doc<"wishSlots">,
  [first, ...others]: Id<"commitments">[],
): Promise<void> {
  await ctx.db.patch("wishSlots", slot._id, {
    commitmentId: first ?? null,
    others: others.length > 0 ? others : undefined,
  });
  await announceAvailability(ctx, slot.wishId);
}

/** Lets others choose the wish again. */
export async function freeSlot(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  commitmentId: Id<"commitments">,
): Promise<void> {
  const slot = await getSlot(ctx, wishId);
  // Emptying a slot that someone else holds would let two people buy the same gift.
  const holders = holdersOf(slot);
  if (!holders.includes(commitmentId)) throw new Error("Commitment does not hold the slot");
  if (slot.fault) throw new Error("Somebody has to sort this out first");
  await keepHolders(
    ctx,
    slot,
    holders.filter((id) => id !== commitmentId),
  );
}
