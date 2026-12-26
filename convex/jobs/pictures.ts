import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { jobFinished, jobStarted } from "../lib/jobRuns.ts";
import { discard } from "../lib/pictures.ts";
import { isShown, markUsed } from "../owner/pictures.ts";

/**
 * Only the Worker can delete the files of a picture, so it calls this several times a day. A row
 * stays until its files are gone. Otherwise a mistake could leave a file that nobody knows about.
 */

const HOUR = 60 * 60 * 1000;
/** No upload takes this long. */
const UPLOAD_TIME = HOUR;
/** For a form that is left open and saved later. */
const UNUSED_LIFETIME = 24 * HOUR;
/** Pictures in one step. Has to fit what `sweepPicturesCall` accepts. */
const STEP = 100;

/** Forgets those whose files are gone, and answers which ones are next. None means it is done. */
export const sweep = internalMutation({
  args: { gone: v.array(v.string()) },
  handler: async (ctx, { gone }): Promise<{ id: Id<"pictures">; key: string }[]> => {
    if (gone.length === 0) await jobStarted(ctx, "pictures");
    for (const pictureId of gone) await forget(ctx, pictureId);
    const now = Date.now();
    await discardOld(ctx, "uploading", now - UPLOAD_TIME);
    await discardOld(ctx, "ready", now - UNUSED_LIFETIME);
    const removed = await ctx.db
      .query("pictures")
      .withIndex("by_state_and_changed", (q) => q.eq("state", "removed"))
      .take(STEP);
    if (removed.length === 0) await jobFinished(ctx, "pictures");
    return removed.map(({ _id: id, key }) => ({ id, key }));
  },
});

async function forget(ctx: MutationCtx, pictureId: string): Promise<void> {
  const id = ctx.db.normalizeId("pictures", pictureId);
  const picture = id && (await ctx.db.get("pictures", id));
  if (picture?.state !== "removed") return;
  const { _id, accountId } = picture;
  await ctx.db.delete("pictures", _id);
  // The rest of a deleted account may have been waiting for this.
  if (!(await ctx.db.get("accounts", accountId))) {
    await ctx.scheduler.runAfter(0, internal.jobs.deletion.erase, { accountId });
  }
}

/** Uploads that failed on the way, and pictures that were never saved with an idea. */
async function discardOld(
  ctx: MutationCtx,
  state: "uploading" | "ready",
  before: number,
): Promise<void> {
  const old = await ctx.db
    .query("pictures")
    .withIndex("by_state_and_changed", (q) => q.eq("state", state).lt("changedAt", before))
    .take(STEP);
  for (const { _id } of old) {
    // Never on the word of its state alone, because a deleted file can't be brought back.
    if (await isShown(ctx, _id)) await markUsed(ctx, _id);
    else await discard(ctx, _id);
  }
}
