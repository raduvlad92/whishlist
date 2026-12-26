import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Nobody sees it from now on. Its files go with the next sweep, see convex/jobs/pictures.ts. */
export async function discard(ctx: MutationCtx, pictureId: Id<"pictures">): Promise<void> {
  const changedAt = Date.now();
  await ctx.db.patch("pictures", pictureId, { state: "removed", wishId: null, changedAt });
}
