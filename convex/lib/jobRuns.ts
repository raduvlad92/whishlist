import type { MutationCtx } from "../_generated/server";

/** Keeps when a scheduled job last started and finished, so that a missing one is noticed. */
async function record(
  ctx: MutationCtx,
  job: string,
  change: { startedAt: number } | { finishedAt: number },
): Promise<void> {
  const last = await ctx.db
    .query("jobRuns")
    .withIndex("by_job", (q) => q.eq("job", job))
    .unique();
  if (last) await ctx.db.patch("jobRuns", last._id, change);
  else await ctx.db.insert("jobRuns", { job, startedAt: Date.now(), finishedAt: null, ...change });
}

export const jobStarted = (ctx: MutationCtx, job: string) =>
  record(ctx, job, { startedAt: Date.now() });
export const jobFinished = (ctx: MutationCtx, job: string) =>
  record(ctx, job, { finishedAt: Date.now() });
