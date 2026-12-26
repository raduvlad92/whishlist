/** What a backup consists of. Convex makes the parts, and scripts/restore.ts puts them together. */

export type Row = { _id: string; _creationTime: number; [field: string]: unknown };

/** Some rows of one table. */
export type BackupPart = { table: string; rows: Row[] };

/** Where a part starts. */
export type BackupPosition = { table: string; cursor: string | null };

/** The part is encrypted. Null if it is not time for a backup. */
export type BackupReply = { part: string; next: BackupPosition | null } | { part: null };

/** The object with the name of the newest backup that is complete. */
export const NEWEST = "newest";
/** The object of a backup that says how many parts it has. */
export const COUNT = "count";
