import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** The signed-in owner. Never accept an owner ID as an argument instead of calling this. */
export async function requireAccount(ctx: QueryCtx): Promise<Doc<"accounts">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not signed in");
  const account = await ctx.db
    .query("accounts")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
  if (!account) throw new Error("No account");
  return account;
}
