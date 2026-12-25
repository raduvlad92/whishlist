import type { WithoutSystemFields } from "convex/server";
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
    .withIndex("by_list_and_state", (q) => q.eq("listId", listId).eq("state", "active"))
    .collect();
  for (const share of shares) await changeMarker(ctx, share._id);
}

export type SelectedWish = { wishId: Id<"wishes">; optionIds: Id<"options">[] };

type NewShare = Omit<WithoutSystemFields<Doc<"shares">>, "state" | "version" | "expiresAt">;

export async function insertShare(
  ctx: MutationCtx,
  share: NewShare,
  wishes: SelectedWish[],
): Promise<Id<"shares">> {
  const fields = { ...share, state: "active" as const, version: 1, expiresAt: null };
  const shareId = await ctx.db.insert("shares", fields);
  await selectOptions(ctx, shareId, wishes);
  return shareId;
}

/** Makes a link show exactly these wishes and options. */
export async function selectOptions(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  wishes: SelectedWish[],
): Promise<void> {
  const old = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", shareId))
    .collect();
  // A new link needs its first marker, whatever it shows.
  let changed = old.length === 0;
  for (const selection of old) {
    const optionIds = wishes.find(({ wishId }) => wishId === selection.wishId)?.optionIds;
    if (optionIds && haveSameItems(optionIds, selection.optionIds)) continue;
    changed = true;
    if (!optionIds) await ctx.db.delete("shareSelections", selection._id);
    else {
      await ctx.db.patch("shareSelections", selection._id, { optionIds, view: newOpaqueValue() });
    }
  }
  for (const { wishId, optionIds } of wishes) {
    if (old.some((selection) => selection.wishId === wishId)) continue;
    changed = true;
    await ctx.db.insert("shareSelections", { shareId, wishId, optionIds, view: newOpaqueValue() });
  }
  if (changed) await changeMarker(ctx, shareId);
}

const haveSameItems = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

/** Changes what a link shows for one wish. It invalidates what guests have loaded. */
export async function setSelectedOptions(
  ctx: MutationCtx,
  selection: Doc<"shareSelections">,
  optionIds: Id<"options">[],
): Promise<void> {
  await ctx.db.patch("shareSelections", selection._id, { optionIds, view: newOpaqueValue() });
  await changeMarker(ctx, selection.shareId);
}
