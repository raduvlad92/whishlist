// Looks at a backup, or puts it in the place of everything that is online. docs/deployment.md says
// when and how, and what has to happen before and after.
//   npm run restore                                        looks at the newest one
//   npm run restore -- 2027-03-14T01-37                    looks at another one
//   npm run restore -- 2027-03-14T01-37 --believe links    restores it
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import type { JWK } from "jose";
import { NEWEST } from "../shared/backup.ts";
import { KEY_FILE } from "./backupKey.ts";
import { convex, NEEDED, openBackup, restore, type Trust } from "./backups.ts";
import { BACKUPS, CONVEX_DEPLOYMENT, WRANGLER } from "./online.ts";

const target = ["--deployment", CONVEX_DEPLOYMENT];

function download(name: string): string {
  const command = `${WRANGLER} r2 object get ${BACKUPS}/${name} --jurisdiction eu --remote --pipe`;
  const { status, stdout, stderr } = spawnSync(command, {
    shell: true,
    encoding: "utf8",
    maxBuffer: 2 ** 30,
  });
  if (status !== 0) throw new Error(`Could not get ${name}: ${stderr.trim()}`);
  return stdout.trim();
}

const [first, ...rest] = process.argv.slice(2);
const name = first ?? download(NEWEST);
if (!/^\d{4}-\d\d-\d\dT\d\d-\d\d$/.test(name)) throw new Error(`Not the name of a backup: ${name}`);
const [flag, trust] = rest;
if (flag && !(flag === "--believe" && trust && trust in NEEDED)) {
  throw new Error(`Usage: npm run restore -- ${name} --believe ${Object.keys(NEEDED).join("|")}`);
}
if (!existsSync(KEY_FILE)) throw new Error(`${KEY_FILE} is missing. Nothing else opens a backup.`);

const key = JSON.parse(readFileSync(KEY_FILE, "utf8")) as JWK;
const backup = await openBackup(download, name, key);
console.log(`Backup ${name} is complete:`);
for (const [table, rows] of backup) console.log(`  ${table}: ${rows.length}`);

if (flag) {
  const paused = convex("env", "get", ...target, "PAUSED");
  if (!/\beverything\b/.test(paused)) {
    const command = `npx convex env set --deployment ${CONVEX_DEPLOYMENT} PAUSED everything`;
    throw new Error(`Keep everyone out first: ${command}`);
  }
  const before = `.local/before-${Date.now()}.zip`;
  convex("export", ...target, "--path", before);
  console.log(`What was online until now is in ${before}. Delete it when you are done.`);
  const file = ".local/restore.zip";
  const count = await restore(backup, { trust: trust as Trust, target, file });
  console.log(`Restored. ${count} accounts that were deleted since are being deleted again.`);
}
