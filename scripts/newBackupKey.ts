// Makes the key for backups. Convex gets the half that can only write them. The other half stays in
// a file here, and nothing else can open them, so keep a copy of it in a password manager.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createBackupKey, KEY_FILE, publicHalf } from "./backupKey.ts";
import { convex } from "./backups.ts";
import { CONVEX_DEPLOYMENT } from "./online.ts";

if (existsSync(KEY_FILE)) {
  throw new Error(
    `${KEY_FILE} exists. Backups made so far need it, so give it another name first.`,
  );
}
const key = await createBackupKey();
mkdirSync(".local", { recursive: true });
writeFileSync(KEY_FILE, JSON.stringify(key), { mode: 0o600 });
const half = JSON.stringify(publicHalf(key));
convex("env", "set", "--deployment", CONVEX_DEPLOYMENT, "BACKUP_KEY", half);
console.log(`The key is in ${KEY_FILE}. Keep a copy of it somewhere safe.`);
