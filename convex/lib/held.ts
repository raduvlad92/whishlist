import { HELD } from "../../shared/commitments.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * Everything that still counts for an idea: the gift, one for each person if several can get it, or
 * the pledges for a contribution in the order they were made. What guests let go of is never read
 * here, because that can be a lot.
 */
export async function heldFor(ctx: QueryCtx, wishId: Id<"wishes">): Promise<Doc<"commitments">[]> {
  const held = await Promise.all(
    HELD.map((state) =>
      ctx.db
        .query("commitments")
        .withIndex("by_wish_and_state", (q) => q.eq("wishId", wishId).eq("state", state))
        .collect(),
    ),
  );
  return held.flat();
}
