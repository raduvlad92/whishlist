import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation } from "../_generated/server";
import { changeMarker } from "../lib/shares.ts";

/** What has to happen after a backup was restored, before anyone can use the app again. */

/** Answers how many accounts are being deleted again. See scripts/restore.ts. */
export const settle = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    let cursor: string | null = null;
    do {
      cursor = await ctx.runMutation(internal.jobs.restored.renew, { cursor });
    } while (cursor !== null);
    const count: number = await ctx.runMutation(internal.jobs.deletion.reapply, {});
    await ctx.runMutation(internal.jobs.consistency.start, {});
    return count;
  },
});

const PAGE = 500;

/** Tells everyone who has a list open that it is another one now. */
export const renew = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }): Promise<string | null> => {
    const shares = await ctx.db.query("shares").paginate({ cursor, numItems: PAGE });
    for (const { _id } of shares.page) await changeMarker(ctx, _id);
    return shares.isDone ? null : shares.continueCursor;
  },
});
