import type { Infer } from "convex/values";
import { isHeld } from "../../shared/commitments.ts";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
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
  const commitments = await ctx.db
    .query("commitments")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  const held = commitments.filter(({ state }) => isHeld(state));
  const [slot] = slots;
  if (!slot || slots.length > 1) return "allocation";
  if (wish.kind === "contribution") {
    const total = held.reduce((sum, { pledged = 0 }) => sum + pledged, 0);
    if (slot.commitmentId || total !== (slot.pledged ?? 0)) return "allocation";
  } else if (held.length > 1 || slot.commitmentId !== (held[0]?._id ?? null)) return "allocation";

  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  const links = [...selections, ...commitments].flatMap(({ shareId }) => shareId ?? []);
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
