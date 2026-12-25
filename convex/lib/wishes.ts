import type { WishInput } from "../../shared/wishes.ts";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { changeMarker, setSelectedOptions } from "./shares.ts";
import { addSlot } from "./slots.ts";

/** The only way to create a wish, so that none can exist without its slot. */
export async function insertWish(
  ctx: MutationCtx,
  listId: Id<"lists">,
  { options, kind, title, note }: WishInput,
): Promise<Id<"wishes">> {
  const last = await ctx.db
    .query("wishes")
    .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
    .order("desc")
    .first();
  const order = last ? last.order + 1 : 0;
  const fields = { kind, title, note, state: "listed" as const, order, revision: 1 };
  const wishId = await ctx.db.insert("wishes", { listId, ...fields });
  await addSlot(ctx, wishId);
  await saveOptions(ctx, wishId, options);
  return wishId;
}

/** Makes a wish's options exactly these, in this order, and returns the ones that remain. */
export async function saveOptions(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  options: WishInput["options"],
): Promise<Id<"options">[]> {
  const old = await ctx.db
    .query("options")
    .withIndex("by_wish_and_order", (q) => q.eq("wishId", wishId))
    .collect();
  const kept: Id<"options">[] = [];
  for (const [order, { id, label, price }] of options.entries()) {
    const existing = old.find(({ _id }) => _id === id);
    if (existing) {
      await ctx.db.patch("options", existing._id, { label, price, order });
      kept.push(existing._id);
    } else {
      await ctx.db.insert("options", { wishId, label, price, order });
    }
  }
  for (const { _id } of old) if (!kept.includes(_id)) await ctx.db.delete("options", _id);
  return kept;
}

/**
 * Brings every link that shows this wish up to date after an edit. Options can only leave a link
 * here, never join it: a new option stays private until the organiser adds it to that link.
 */
export async function refreshLinks(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  remaining: Id<"options">[],
): Promise<void> {
  for (const selection of await selectionsOf(ctx, wishId)) {
    const optionIds = selection.optionIds.filter((id) => remaining.includes(id));
    if (selection.optionIds.length > 0) await setSelectedOptions(ctx, selection, optionIds);
  }
}

export async function removeFromLinks(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  for (const { _id, shareId } of await selectionsOf(ctx, wishId)) {
    await ctx.db.delete("shareSelections", _id);
    await changeMarker(ctx, shareId);
  }
}

function selectionsOf(ctx: MutationCtx, wishId: Id<"wishes">) {
  return ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
}
