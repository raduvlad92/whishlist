import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Random and meaningless to the reader. A counter would let a guest count changes. */
export function newOpaqueValue(): string {
  return crypto.randomUUID();
}

/** Never read the current marker here. That alone would bring the conflicts back. */
export async function changeMarker(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const committedAt = ctx.db.vars.commitTs;
  await ctx.db.insert("shareMarkers", { shareId, value: newOpaqueValue(), committedAt });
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

/** Tells everyone with a link, including the recipient, that the list itself was edited. */
export async function announceEdit(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  const shares = await ctx.db
    .query("shares")
    .withIndex("by_list", (q) => q.eq("listId", listId))
    .collect();
  for (const share of shares) if (share.state === "active") await changeMarker(ctx, share._id);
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
