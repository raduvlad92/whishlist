import type { Doc, Id } from "../_generated/dataModel";
import { env, type QueryCtx } from "../_generated/server";

/** Whoever looks after the app, by their IDs at Clerk. */
export const allOperators = () => JSON.parse(env.SUPPORT_OPERATORS ?? "[]") as string[];

// Without whoever vouches for them, which is Clerk for everyone.
export const isOperator = ({ tokenIdentifier }: Doc<"accounts">) =>
  allOperators().includes(tokenIdentifier.split("|").at(-1)!);

/**
 * Whether a list is an operator's own. Those are left out of everything that is counted: they are
 * often for trying something out, and a number could spoil the surprise of whoever reads it.
 */
export async function isOperators(ctx: QueryCtx, listId: Id<"lists">): Promise<boolean> {
  if (allOperators().length === 0) return false;
  const list = await ctx.db.get("lists", listId);
  const account = list && (await ctx.db.get("accounts", list.accountId));
  return account !== null && isOperator(account);
}
