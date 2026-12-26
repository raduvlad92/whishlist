import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { compactDecrypt, importJWK, type JWK } from "jose";
import { type BackupPart, type BackupPosition, COUNT, type Row } from "../shared/backup.ts";
import { type Entry, zip } from "../web/owner/zip.ts";

/** Turns what worker/backup.ts stored into the data of the app again. */

export type Tables = Map<string, Row[]>;
/** Reads an object from the bucket. */
export type Read = (name: string) => string | Promise<string>;

/** Throws if anything is missing, damaged, or for another key. */
export async function openBackup(read: Read, name: string, privateKey: JWK): Promise<Tables> {
  const key = await importJWK(privateKey, "ECDH-ES");
  const count = Number(await read(`${name}/${COUNT}`));
  if (!(count > 0)) throw new Error(`The backup ${name} is not complete.`);
  const tables: Tables = new Map();
  for (let index = 0; index < count; index++) {
    const { plaintext } = await compactDecrypt(await read(`${name}/${index}`), key);
    const { table, rows } = JSON.parse(new TextDecoder().decode(plaintext)) as BackupPart;
    tables.set(table, [...(tables.get(table) ?? []), ...rows]);
  }
  return tables;
}

/**
 * How far what is in the database right now can still be believed. "links" is for when only ideas
 * or gifts were damaged, and "deletions" for when links or lists were as well.
 */
export type Trust = "links" | "deletions" | "nothing";

/** The tables that `combine` needs from the database, by how far they can be believed. */
export const NEEDED: Record<Trust, string[]> = {
  links: ["deletionLedger", "pictures", "shares", "shareSecrets", "lists", "commitments"],
  deletions: ["deletionLedger", "pictures"],
  nothing: [],
};

/**
 * The backup, but without what people took back since. A link that was stopped or replaced must
 * not open a list again, a list that was closed stays closed, and nobody gets a name back that they
 * removed. Everything else is as it was.
 */
export function combine(backup: Tables, current: Tables, trust: Trust, now: number): Tables {
  const result: Tables = new Map(backup);
  const replace = (table: string, change: (row: Row, newer: Row | undefined) => Row) => {
    const newer = new Map((current.get(table) ?? []).map((row) => [row._id, row]));
    result.set(
      table,
      (backup.get(table) ?? []).map((row) => change(row, newer.get(row._id))),
    );
  };
  if (trust === "nothing") return result;

  // It knows every deletion up to now. `settle` in convex/jobs/restored.ts repeats them.
  result.set("deletionLedger", current.get("deletionLedger") ?? []);
  // Nothing names the files of pictures that came later. This is how the Worker deletes them.
  const known = new Set((backup.get("pictures") ?? []).map(({ _id }) => _id));
  const later = (current.get("pictures") ?? []).filter(({ _id }) => !known.has(_id));
  result.set("pictures", [
    ...(backup.get("pictures") ?? []),
    ...later.map((row) => ({ ...row, state: "removed", changedAt: now })),
  ]);
  if (trust === "deletions") return result;

  replace("shares", (row, newer) => (newer ? { ...row, ...only(newer, ACCESS) } : row));
  const shares = new Set((backup.get("shares") ?? []).map(({ _id }) => _id));
  result.set(
    "shareSecrets",
    (current.get("shareSecrets") ?? []).filter(({ shareId }) => shares.has(shareId as string)),
  );
  replace("lists", (row, newer) =>
    newer ? { ...row, ...only(newer, ["state", "closedAt"]) } : row,
  );
  replace("commitments", (row, newer) => {
    const { guestName, ...rest } = row;
    return guestName !== undefined && newer?.guestName !== undefined ? row : (rest as Row);
  });
  return result;
}

/** What decides whether a link opens anything. */
const ACCESS = ["state", "version", "secretDigest", "expiresAt", "suspended"];
/** With undefined for what is missing, so that it is missing from the backup as well. */
const only = (row: Row, fields: string[]) =>
  Object.fromEntries(fields.map((field) => [field, row[field]]));

/** A file for `npx convex import`. Tables that are not in it end up empty. */
export async function importFile(tables: Tables): Promise<Uint8Array> {
  const text = (rows: unknown[]) =>
    new TextEncoder().encode(rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
  const filled = [...tables].filter(([, rows]) => rows.length > 0);
  const numbers = filled.map(([name, [first]]) => ({ name, id: tableNumber(first!._id) }));
  const entries: Entry[] = [
    // IDs contain the number of their table, so a new database has to use the same ones.
    { name: "_tables/documents.jsonl", content: text(numbers) },
    ...filled.map(([name, rows]) => ({ name: `${name}/documents.jsonl`, content: text(rows) })),
  ];
  return new Uint8Array(await zip(entries, new Date()).arrayBuffer());
}

const DIGITS = "0123456789abcdefghjkmnpqrstvwxyz";

/** An ID starts with the number of its table, seven bits in each byte and the lowest ones first. */
export function tableNumber(id: string): number {
  let bits = 0;
  let waiting = 0;
  let number = 0;
  let shift = 0;
  for (const digit of id) {
    bits = ((bits << 5) | DIGITS.indexOf(digit)) & 0xfff;
    waiting += 5;
    if (waiting < 8) continue;
    waiting -= 8;
    const byte = (bits >> waiting) & 0xff;
    number |= (byte & 0x7f) << shift;
    shift += 7;
    if (byte < 0x80) return number;
  }
  throw new Error(`Not an ID: ${id}`);
}

/** Runs the Convex command-line tool, and answers what it printed. */
export function convex(...args: string[]): string {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["node_modules/convex/bin/main.js", ...args],
    { encoding: "utf8", maxBuffer: 2 ** 30 },
  );
  if (status !== 0) throw new Error(`convex ${args[0]} failed: ${stderr.trim()}`);
  return stdout;
}

/** Reads tables as they are right now, the same way as for a backup. */
function readTables(names: string[], target: string[]): Tables {
  const tables: Tables = new Map();
  for (const table of names) {
    const rows: Row[] = [];
    let at: BackupPosition | null = { table, cursor: null };
    while (at?.table === table) {
      const answer = convex("run", ...target, "jobs/backup:read", JSON.stringify({ at }));
      const { part, next } = JSON.parse(answer) as {
        part: BackupPart;
        next: BackupPosition | null;
      };
      rows.push(...part.rows);
      at = next;
    }
    tables.set(table, rows);
  }
  return tables;
}

type Restoring = {
  trust: Trust;
  /** How the Convex command-line tool finds the database. Empty for the one on this machine. */
  target: string[];
  /** Where to put the file for the import. */
  file: string;
};

/**
 * Replaces everything in the database. Nobody may use the app meanwhile. Answers how many accounts
 * are being deleted again.
 */
export async function restore(backup: Tables, { trust, target, file }: Restoring): Promise<number> {
  const current = readTables(NEEDED[trust], target);
  writeFileSync(file, await importFile(combine(backup, current, trust, Date.now())));
  try {
    convex("import", ...target, "--replace-all", "--yes", file);
  } finally {
    // It has everything in it that people entrusted to us.
    rmSync(file);
  }
  return Number(convex("run", ...target, "jobs/restored:settle"));
}
