import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** The last time that this person deleted their account, if they ever did. */
export function findRemoval(
  ctx: QueryCtx,
  tokenIdentifier: string,
): Promise<Doc<"deletionLedger"> | null> {
  return ctx.db
    .query("deletionLedger")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .order("desc")
    .first();
}
