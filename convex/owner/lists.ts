import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireAccount } from "./account.ts";

const MAX_WISHES_PER_LIST = 200;

/** Ordinary editing view. It says nothing about reservations and never reads their tables. */
export const get = query({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const account = await requireAccount(ctx);
    const list = await ctx.db.get("lists", listId);
    if (!list || list.accountId !== account._id) return null;
    const wishes = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
      .take(MAX_WISHES_PER_LIST);
    return {
      id: list._id,
      title: list.title,
      state: list.state,
      revision: list.revision,
      wishes: await Promise.all(
        wishes.map(async (wish) => ({
          id: wish._id,
          kind: wish.kind,
          title: wish.title,
          note: wish.note,
          revision: wish.revision,
          options: (
            await ctx.db
              .query("options")
              .withIndex("by_wish_and_order", (q) => q.eq("wishId", wish._id))
              .collect()
          ).map(({ _id, label, price }) => ({ id: _id, label, price })),
        })),
      ),
    };
  },
});
