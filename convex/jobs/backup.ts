import { CompactEncrypt, importJWK } from "jose";
import { v } from "convex/values";
import type { BackupPart, BackupPosition } from "../../shared/backup.ts";
import type { TableNames } from "../_generated/dataModel";
import { env, internalMutation, internalQuery } from "../_generated/server";
import { jobFinished, jobStarted } from "../lib/jobRuns.ts";
import schema from "../schema.ts";

/**
 * A copy of the data for every day, which the Worker fetches in parts and puts into a bucket. The
 * parts are encrypted for a key that neither of the two has, so the Worker can't read them. They
 * are read one after the other, and people go on using the app meanwhile. A wish that somebody
 * chooses at that moment can contradict itself afterwards, which convex/jobs/consistency.ts finds.
 * docs/deployment.md says how to restore one.
 */

const JOB = "backup";
const HOUR = 60 * 60 * 1000;
/** The Worker asks every four hours, so this makes one a day, and another attempt after a failure. */
const REST = 22 * HOUR;
/** Bytes of rows in one part. What we send for it is a third longer. */
const PART = 2_000_000;

const LEFT_OUT: TableNames[] = [
  // Guests can take back their address at any time, and no backup may bring it back.
  "contacts",
  "outbox",
  // These work once and for a day.
  "recoveries",
  // Made again as soon as somebody reads an idea in another language.
  "translations",
  "translationCounts",
  // Every link gets a new one after a backup was restored, see convex/jobs/restored.ts.
  "shareMarkers",
];
const TABLES = (Object.keys(schema.tables) as TableNames[]).filter(
  (table) => !LEFT_OUT.includes(table),
);

/** Whether it is time for one. */
export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    if (!env.BACKUP_KEY) return false;
    const last = await ctx.db
      .query("jobRuns")
      .withIndex("by_job", (q) => q.eq("job", JOB))
      .unique();
    if ((last?.finishedAt ?? 0) > Date.now() - REST) return false;
    await jobStarted(ctx, JOB);
    return true;
  },
});

/** The part at this position, and where the next one is. The first is at null. */
export const read = internalQuery({
  args: {
    at: v.union(v.object({ table: v.string(), cursor: v.union(v.string(), v.null()) }), v.null()),
  },
  handler: async (ctx, { at }): Promise<{ part: BackupPart; next: BackupPosition | null }> => {
    const index = at ? TABLES.findIndex((table) => table === at.table) : 0;
    const table = TABLES[index];
    if (!table) throw new Error("No such table");
    const { page, isDone, continueCursor } = await ctx.db
      .query(table)
      .paginate({ cursor: at?.cursor ?? null, numItems: 5_000, maximumBytesRead: PART });
    const following = TABLES[index + 1];
    const next = isDone
      ? following
        ? { table: following, cursor: null }
        : null
      : { table, cursor: continueCursor };
    return { part: { table, rows: page }, next };
  },
});

/** Only whoever has the other half of the key can read this. */
export async function seal(part: BackupPart): Promise<string> {
  const key = await importJWK(JSON.parse(env.BACKUP_KEY!), "ECDH-ES");
  return new CompactEncrypt(new TextEncoder().encode(JSON.stringify(part)))
    .setProtectedHeader({ alg: "ECDH-ES", enc: "A256GCM" })
    .encrypt(key);
}

/** The Worker has stored every part. */
export const finish = internalMutation({
  args: {},
  handler: (ctx): Promise<void> => jobFinished(ctx, JOB),
});
