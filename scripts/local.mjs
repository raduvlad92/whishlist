// Runs a command against a Convex backend on this machine. Needs no account.
//   node scripts/local.mjs vite
// Exits with the command's own exit code, so checks can use it directly.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { exportJWK, generateKeyPair } from "jose";
import { randomSecret } from "../shared/crypto.ts";
import { createBackupKey, publicHalf } from "./backupKey.ts";
import { MAILBOX, startMailbox } from "./mailbox.mjs";
import { SHOP_PROXY, startShops } from "./shops.mjs";
import { startTranslator, TRANSLATOR } from "./translator.mjs";

const KEYS_FILE = ".local/keys.json";
const isWindows = process.platform === "win32";
const command = process.argv.slice(2).join(" ");
if (!command) throw new Error("Usage: node scripts/local.mjs <command>");

/** Every clone makes its own keys, so none ever needs to be committed or shared. */
async function localKeys() {
  const saved = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, "utf8")) : {};
  if (saved.backupKey) return saved;
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  const kid = "local-test-issuer";
  const keys = {
    backupKey: await createBackupKey(),
    serviceKey: { id: "local", secret: randomSecret() },
    linkKey: { id: "local", secret: randomSecret() },
    ownerPrivateJwk: { ...(await exportJWK(privateKey)), kid, alg: "ES256" },
    ownerJwks: { keys: [{ ...(await exportJWK(publicKey)), kid, alg: "ES256", use: "sig" }] },
    // What is there already stays, because the database was made with it.
    ...saved,
  };
  mkdirSync(".local", { recursive: true });
  writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));
  return keys;
}

const start = (line, stdio) => spawn(line, { shell: true, stdio, detached: !isWindows });

function run(line) {
  return new Promise((resolve, reject) => {
    const child = start(line, ["ignore", "inherit", "inherit"]);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Failed: ${line}`))));
  });
}

/** `shell: true` puts a shell in between, so stopping only the child would orphan the backend. */
function stop(child) {
  if (child.exitCode !== null) return;
  if (isWindows) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else process.kill(-child.pid, "SIGTERM");
}

const keys = await localKeys();
// Provisions without pushing. The first push needs the variables that are set just below.
if (!existsSync(".env.local")) await run("npx convex dev --once --skip-push");

writeFileSync(
  ".local/convex.env",
  [
    "APP_ENV=local",
    `SERVICE_KEYS='${JSON.stringify({ [keys.serviceKey.id]: keys.serviceKey.secret })}'`,
    `LINK_KEYS='${JSON.stringify([keys.linkKey])}'`,
    `TEST_AUTH_JWKS='${JSON.stringify(keys.ownerJwks)}'`,
    `SUPPORT_OPERATORS='["support"]'`,
    // Set it in the terminal to see what people see then. The word has no meaning.
    `PAUSED=${process.env.PAUSED || "nothing"}`,
    "RESEND_KEY=local",
    "MAIL_FROM=Wishlist <gifts@wishlist.test>",
    // Where the app runs, see vite.config.ts and playwright.config.ts.
    `APP_URL=${command.startsWith("vite") ? "http://localhost:5190" : "http://127.0.0.1:4173"}`,
    `RESEND_URL=${MAILBOX}`,
    `BACKUP_KEY='${JSON.stringify(publicHalf(keys.backupKey))}'`,
    // Set it in the terminal to see the app without a shop. The word has no meaning.
    `SHOPS_OFF=${process.env.SHOPS_OFF || "nothing"}`,
    `SHOP_PROXY=${SHOP_PROXY}`,
  ].join("\n"),
);
await run("npx convex env set --force --from-file .local/convex.env");

const settings = readFileSync(".env.local", "utf8");
const url = settings.match(/^VITE_CONVEX_URL=(.+)$/m)?.[1];
const siteUrl = settings.match(/^VITE_CONVEX_SITE_URL=(.+)$/m)?.[1];
if (!url || !siteUrl) throw new Error(".env.local is incomplete. Delete it and try again.");
writeFileSync(
  ".dev.vars",
  [
    `CONVEX_URL=${url.trim()}`,
    `CONVEX_SITE_URL=${siteUrl.trim()}`,
    `SERVICE_KEY_ID=${keys.serviceKey.id}`,
    `SERVICE_KEY_SECRET=${keys.serviceKey.secret}`,
  ].join("\n"),
);

// Nobody real, for the page about privacy. The build puts it in.
process.env.VITE_CONTACT ??= JSON.stringify({
  name: "Alex Example",
  address: "Example Street 1\n12345 Example Town",
  email: "hello@wishlist.test",
});

// The same for the real translator, which only the app online has.
process.env.VITE_TRANSLATOR = TRANSLATOR;

startMailbox();
startShops();
startTranslator();
const backend = start("npx convex dev --tail-logs disable", ["ignore", "inherit", "pipe"]);
let task;
const finish = (code) => {
  if (task) stop(task);
  stop(backend);
  process.exitCode = code;
};
process.on("SIGINT", () => finish(130));
process.on("SIGTERM", () => finish(143));

backend.on("exit", (code) => finish(process.exitCode ?? code ?? 1));
// The Convex CLI reports progress on stderr.
backend.stderr.on("data", (chunk) => {
  process.stderr.write(chunk);
  if (task || !String(chunk).includes("Convex functions ready")) return;
  task = start(command, ["inherit", "inherit", "inherit"]);
  task.on("exit", (code) => finish(code ?? 1));
});
