import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { heldFor } from "./held.ts";
import { holdersOf } from "./slots.ts";
import type { fault } from "./validators.ts";

export type Fault = Infer<typeof fault>;

/**
 * Whether what we know about a wish contradicts itself. Every change keeps this in order, so
 * anything found here is a bug.
 */
export async function findFault(ctx: QueryCtx, wishId: Id<"wishes">): Promise<Fault | null> {
  const wish = await ctx.db.get("wishes", wishId);
  const list = wish && (await ctx.db.get("lists", wish.listId));
  // Nobody can choose anything on a closed list, and its account may be half deleted.
  if (!list || list.state === "closed" || list.state === "archived") return null;

  const slots = await ctx.db
    .query("wishSlots")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  const held = await heldFor(ctx, wishId);
  const [slot] = slots;
  if (!slot || slots.length > 1) return "allocation";
  const holders = holdersOf(slot);
  if (wish.kind === "contribution") {
    const total = held.reduce((sum, { pledged = 0 }) => sum + pledged, 0);
    if (holders.length > 0 || total !== (slot.pledged ?? 0)) return "allocation";
  } else if (
    // More people than can get it is no fault, because the organiser may have lowered that since.
    new Set(holders).size !== held.length ||
    holders.length !== held.length ||
    !held.every(({ _id }) => holders.includes(_id))
  ) {
    return "allocation";
  }

  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  const links = [...selections, ...held].flatMap(({ shareId }) => shareId ?? []);
  for (const shareId of new Set(links)) {
    const share = await ctx.db.get("shares", shareId);
    if (share && share.listId !== list._id) return "exposure";
  }
  for (const optionId of new Set(selections.flatMap(({ optionIds }) => optionIds))) {
    const option = await ctx.db.get("options", optionId);
    if (option && option.wishId !== wishId) return "exposure";
  }
  return null;
}
