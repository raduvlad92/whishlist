import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Nobody sees it from now on. Its files go with the next sweep, see convex/jobs/pictures.ts. */
export async function discard(ctx: MutationCtx, pictureId: Id<"pictures">): Promise<void> {
  await ctx.db.patch("pictures", pictureId, { state: "removed", changedAt: Date.now() });
}
