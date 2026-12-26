import { type BackupPosition, type BackupReply, COUNT, NEWEST } from "../shared/backup.ts";
import { servicePaths } from "../shared/contracts.ts";
import { callConvex, type ConvexReply } from "./convex.ts";
import type { Env } from "./env.ts";

/**
 * Stores a copy of all data, if it is time for one. We can't read it, see convex/jobs/backup.ts.
 * An attempt that fails leaves parts without a count, and the next one starts over. The bucket
 * itself deletes everything after 30 days.
 */
export async function backUp(env: Env): Promise<void> {
  /** Such as "2027-03-14T01-37". */
  const name = new Date().toISOString().slice(0, 16).replace(":", "-");
  let at: BackupPosition | null = null;
  let count = 0;
  do {
    const reply: ConvexReply<BackupReply> = await callConvex(env, servicePaths.backup, { at });
    if (reply.status !== 200 || reply.body.part === null) return;
    await env.BACKUPS.put(`${name}/${count}`, reply.body.part);
    count++;
    at = reply.body.next;
  } while (at);
  await env.BACKUPS.put(`${name}/${COUNT}`, String(count));
  await env.BACKUPS.put(NEWEST, name);
  await callConvex(env, servicePaths.finishBackup, {});
}
