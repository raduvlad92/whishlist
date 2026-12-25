import { v } from "convex/values";
import { moveBefore } from "../../shared/order.ts";
import { LIMITS, type WishInput, wishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type QueryCtx } from "../_generated/server";
import { kind, offer, price, terms } from "../lib/validators.ts";
import {
  announceMove,
  insertWish,
  listedWishes,
  optionsOf,
  refreshLinks,
  removeFromLinks,
  saveOptions,
  wasShared,
} from "../lib/wishes.ts";
import { requireEditableList } from "./account.ts";
import { check, refuse } from "./input.ts";

const wishFields = v.object({
  kind,
  title: v.string(),
  note: v.union(v.string(), v.null()),
  mostWanted: v.boolean(),
  terms,
  tags: v.array(v.string()),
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
    if ((await listedWishes(ctx, list._id)).length >= LIMITS.wishesPerList) throw refuse("limit");
    return insertWish(ctx, list._id, check(wishInput, wish));
  },
});

export async function requireWish(
  ctx: QueryCtx,
  wishId: string,
  /** The version the organiser was looking at, if it matters. */
  revision?: number,
): Promise<Doc<"wishes">> {
  const id = ctx.db.normalizeId("wishes", wishId);
  const wish = id && (await ctx.db.get("wishes", id));
  if (!wish || wish.state !== "listed") throw refuse("not_found");
  await requireEditableList(ctx, wish.listId);
  if (revision !== undefined && wish.revision !== revision) throw refuse("conflict");
  return wish;
}

export const update = mutation({
  args: { wishId: v.string(), revision: v.number(), wish: wishFields },
  handler: async (ctx, args): Promise<null> => {
    const wish = await requireWish(ctx, args.wishId, args.revision);
    const { options, ...fields } = check(wishInput, args.wish);
    if (await wasShared(ctx, wish)) {
      if (fields.kind !== wish.kind) throw refuse("kind_locked");
      // Refused whether or not anything was pledged. See convex/coordination/targets.ts.
      if (wish.kind === "contribution" && !(await hasSamePrice(ctx, wish._id, options[0]))) {
        throw refuse("target_locked");
      }
    }
    await ctx.db.patch("wishes", wish._id, { ...fields, revision: wish.revision + 1 });
    await saveOptions(ctx, wish._id, options);
    await refreshLinks(ctx, wish._id);
    return null;
  },
});

async function hasSamePrice(
  ctx: QueryCtx,
  wishId: Id<"wishes">,
  option: WishInput["options"][number] | undefined,
): Promise<boolean> {
  const [saved] = await optionsOf(ctx, wishId);
  const [a, b] = [saved?.price, option?.price];
  return a?.amountMinor === b?.amountMinor && a?.currency === b?.currency;
}

/**
 * Puts a wish directly in front of another one, or at the end. Its place is not part of what the
 * form edits, so this neither needs a revision nor changes it.
 */
export const move = mutation({
  args: { wishId: v.string(), before: v.union(v.string(), v.null()) },
  handler: async (ctx, { wishId, before }): Promise<null> => {
    const wish = await requireWish(ctx, wishId);
    const wishes = await listedWishes(ctx, wish.listId);
    const old = wishes.map(({ _id }): string => _id);
    if (before !== null && !old.includes(before)) throw refuse("not_found");
    const ids = moveBefore(old, wish._id, before);
    if (ids.every((id, index) => id === old[index])) return null;
    for (const { _id, order } of wishes) {
      const place = ids.indexOf(_id);
      if (order !== place) await ctx.db.patch("wishes", _id, { order: place });
    }
    await announceMove(ctx, wish._id);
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
