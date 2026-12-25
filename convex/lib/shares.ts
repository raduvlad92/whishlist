import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Random and meaningless to the reader. A counter would let a guest count changes. */
export function newOpaqueValue(): string {
  return crypto.randomUUID();
}

export async function changeMarker(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const marker = await ctx.db
    .query("shareMarkers")
    .withIndex("by_share", (q) => q.eq("shareId", shareId))
    .unique();
  if (marker) await ctx.db.patch("shareMarkers", marker._id, { value: newOpaqueValue() });
}

/**
 * Tells every guest link that shows this wish that its availability changed. Links that do not
 * show it stay untouched, and so do recipient links, which must never react to a reservation.
 */
export async function announceAvailability(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  for (const selection of selections) {
    if (selection.optionIds.length === 0) continue;
    const share = await ctx.db.get("shares", selection.shareId);
    if (share?.state === "active" && share.role === "guest") await changeMarker(ctx, share._id);
  }
}

/** The only way to change what a link shows for a wish. It invalidates what guests have loaded. */
export async function setSelectedOptions(
  ctx: MutationCtx,
  selection: Doc<"shareSelections">,
  optionIds: Id<"options">[],
): Promise<void> {
  await ctx.db.patch("shareSelections", selection._id, { optionIds, view: newOpaqueValue() });
  await changeMarker(ctx, selection.shareId);
}
