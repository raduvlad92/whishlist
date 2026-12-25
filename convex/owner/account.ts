import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type QueryCtx } from "../_generated/server";
import { refuse } from "./input.ts";

async function findAccount(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not signed in");
  const { tokenIdentifier } = identity;
  const account = await ctx.db
    .query("accounts")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
  return { tokenIdentifier, account };
}

/** The signed-in owner. Never accept an owner ID as an argument instead of calling this. */
export async function requireAccount(ctx: QueryCtx): Promise<Doc<"accounts">> {
  const { account } = await findAccount(ctx);
  if (!account) throw new Error("No account");
  return account;
}

/** A list, only if it belongs to the signed-in owner. Someone else's looks like a missing one. */
export async function findOwnList(ctx: QueryCtx, listId: string): Promise<Doc<"lists"> | null> {
  const account = await requireAccount(ctx);
  const id = ctx.db.normalizeId("lists", listId);
  const list = id && (await ctx.db.get("lists", id));
  return list?.accountId === account._id ? list : null;
}

/** A list the signed-in owner may still change. */
export async function requireEditableList(ctx: QueryCtx, listId: string): Promise<Doc<"lists">> {
  const list = await findOwnList(ctx, listId);
  if (!list || (list.state !== "draft" && list.state !== "active")) throw refuse("not_found");
  return list;
}

/** Called after every sign-in. Creates the account the first time. */
export const ensure = mutation({
  args: {},
  handler: async (ctx): Promise<Id<"accounts">> => {
    const { tokenIdentifier, account } = await findAccount(ctx);
    return account?._id ?? (await ctx.db.insert("accounts", { tokenIdentifier }));
  },
});
