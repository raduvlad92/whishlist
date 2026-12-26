import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { findFault } from "../lib/faults.ts";
import { jobFinished, jobStarted } from "../lib/jobRuns.ts";
import { announceAvailability } from "../lib/shares.ts";

/**
 * Looks for wishes about which we contradict ourselves, such as one that two people have. Nobody
 * can choose such a wish until it is in order again, and whoever has it keeps it. This never
 * repairs anything, because it can't know what the people involved have agreed on or bought.
 */

const JOB = "consistency";

/** Called by the clock, see convex/crons.ts. */
export const start = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    await jobStarted(ctx, JOB);
    await ctx.scheduler.runAfter(0, internal.jobs.consistency.check, {});
  },
});

/** Reads without a transaction around everything, so that it is never in the way of guests. */
export const check = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    let cursor: string | null = null;
    do {
      const page: Suspects = await ctx.runQuery(internal.jobs.consistency.suspects, { cursor });
      for (const wishId of page.wishIds) {
        await ctx.runMutation(internal.jobs.consistency.settle, { wishId });
      }
      cursor = page.next;
    } while (cursor !== null);
    await ctx.runMutation(internal.jobs.consistency.finish, {});
  },
});

type Suspects = { wishIds: Id<"wishes">[]; next: string | null };

/** Few, because a contribution can have many pledges. */
const PAGE = 20;

/** Wishes that are not marked the way they should be. */
export const suspects = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }): Promise<Suspects> => {
    const slots = await ctx.db.query("wishSlots").paginate({ cursor, numItems: PAGE });
    const wishIds = new Set<Id<"wishes">>();
    for (const { wishId, fault = null } of slots.page) {
      if ((await findFault(ctx, wishId)) !== fault) wishIds.add(wishId);
    }
    return { wishIds: [...wishIds], next: slots.isDone ? null : slots.continueCursor };
  },
});

/** Closes a wish that is not in order, and opens one that is again. */
export const settle = internalMutation({
  args: { wishId: v.id("wishes") },
  handler: async (ctx, { wishId }): Promise<void> => {
    const fault = await findFault(ctx, wishId);
    const slots = await ctx.db
      .query("wishSlots")
      .withIndex("by_wish", (q) => q.eq("wishId", wishId))
      .collect();
    for (const { _id } of slots) {
      await ctx.db.patch("wishSlots", _id, { fault: fault ?? undefined });
    }
    await announceAvailability(ctx, wishId);
    if (fault) console.error(JSON.stringify({ event: "fault", fault, wishId }));
  },
});

export const finish = internalMutation({
  args: {},
  handler: (ctx): Promise<void> => jobFinished(ctx, JOB),
});
