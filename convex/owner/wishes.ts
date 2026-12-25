import { v } from "convex/values";
import { LIMITS, wishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type QueryCtx } from "../_generated/server";
import { offer, price } from "../lib/validators.ts";
import { insertWish, refreshLinks, removeFromLinks, saveOptions } from "../lib/wishes.ts";
import { requireEditableList } from "./account.ts";
import { check, refuse } from "./input.ts";

const wishFields = v.object({
  kind: v.union(v.literal("exact"), v.literal("any_one")),
  title: v.string(),
  note: v.union(v.string(), v.null()),
  options: v.array(
    v.object({
      id: v.union(v.string(), v.null()),
      label: v.string(),
      price: v.union(price, v.null()),
      offers: v.array(offer.omit("id").extend({ id: v.union(v.string(), v.null()) })),
    }),
  ),
});

export const add = mutation({
  args: { listId: v.string(), wish: wishFields },
  handler: async (ctx, { listId, wish }): Promise<Id<"wishes">> => {
    const list = await requireEditableList(ctx, listId);
    const listed = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_state_and_order", (q) =>
        q.eq("listId", list._id).eq("state", "listed"),
      )
      .take(LIMITS.wishesPerList);
    if (listed.length >= LIMITS.wishesPerList) throw refuse("limit");
    return insertWish(ctx, list._id, check(wishInput, wish));
  },
});

async function requireWish(ctx: QueryCtx, wishId: string, revision: number): Promise<Doc<"wishes">> {
  const id = ctx.db.normalizeId("wishes", wishId);
  const wish = id && (await ctx.db.get("wishes", id));
  if (!wish || wish.state !== "listed") throw refuse("not_found");
  await requireEditableList(ctx, wish.listId);
  if (wish.revision !== revision) throw refuse("conflict");
  return wish;
}

export const update = mutation({
  args: { wishId: v.string(), revision: v.number(), wish: wishFields },
  handler: async (ctx, args): Promise<null> => {
    const wish = await requireWish(ctx, args.wishId, args.revision);
    const { options, ...fields } = check(wishInput, args.wish);
    if (fields.kind !== wish.kind) {
      const shared = await ctx.db
        .query("shareSelections")
        .withIndex("by_wish", (q) => q.eq("wishId", wish._id))
        .first();
      if (shared) throw refuse("kind_locked");
    }
    await ctx.db.patch("wishes", wish._id, { ...fields, revision: wish.revision + 1 });
    await saveOptions(ctx, wish._id, options);
    await refreshLinks(ctx, wish._id);
    return null;
  },
});

/**
 * Takes a wish off every link. It is kept, because someone may have chosen it already and still
 * needs their receipt. The organiser is told the same thing either way.
 */
export const withdraw = mutation({
  args: { wishId: v.string(), revision: v.number() },
  handler: async (ctx, { wishId, revision }): Promise<null> => {
    const wish = await requireWish(ctx, wishId, revision);
    await ctx.db.patch("wishes", wish._id, { state: "withdrawn", revision: revision + 1 });
    await removeFromLinks(ctx, wish._id);
    return null;
  },
});
