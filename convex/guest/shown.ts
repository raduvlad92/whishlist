import { LIMITS } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { onLink } from "../lib/shares.ts";

/** An idea as a link shows it, with nothing about reservations. */
export type ShownWish = {
  wish: Doc<"wishes">;
  /** Random value that changes when what the link shows of it changes. */
  view: string;
  /** Never empty, and with only those shops that the link shows. */
  options: Doc<"options">[];
};

/** Everything the link shows, in order. */
export async function allShown(ctx: QueryCtx, share: Doc<"shares">): Promise<ShownWish[]> {
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id))
    .take(LIMITS.wishesPerList);
  const shown = await Promise.all(selections.map((selection) => show(ctx, share, selection)));
  return shown.filter((one) => one !== null).sort((a, b) => a.wish.order - b.wish.order);
}

/** One idea. Null if the link does not show it. */
export async function findShown(
  ctx: QueryCtx,
  share: Doc<"shares">,
  wishId: Id<"wishes">,
): Promise<ShownWish | null> {
  const selection = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id).eq("wishId", wishId))
    .unique();
  return selection && show(ctx, share, selection);
}

async function show(
  ctx: QueryCtx,
  share: Doc<"shares">,
  selection: Doc<"shareSelections">,
): Promise<ShownWish | null> {
  const wish = await ctx.db.get("wishes", selection.wishId);
  if (!wish) return null;
  const saved = await Promise.all(selection.optionIds.map((id) => ctx.db.get("options", id)));
  const options = saved
    .flatMap((option) => onLink(share, wish.kind, option, selection) ?? [])
    .sort((a, b) => a.order - b.order);
  return options.length > 0 ? { wish, view: selection.view, options } : null;
}
