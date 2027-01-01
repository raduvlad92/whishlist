// Puts the app online: builds it, updates the Convex backend, then the Worker that talks to it.
//   npm run deploy
// Needs the Convex and Wrangler command-line tools to be signed in. Everything below is public.
// docs/deployment.md lists the secrets, which only Convex and Cloudflare hold.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { readContact } from "../shared/contact.ts";
import { randomSecret } from "../shared/crypto.ts";
import { readUsage } from "./convexUsage.ts";
import { CONVEX_DEPLOYMENT, WRANGLER } from "./online.ts";

const DOMAIN = "wishlist.deletecookies.dev";
const CONVEX_URL = `https://${CONVEX_DEPLOYMENT}.eu-west-1.convex.cloud`;
const CLERK_KEY = "pk_test_aG9seS1yYWNjb29uLTEzMDcuY2xlcmsuYWNjb3VudHMuZGV2JA";
/** Who runs the app: a name, an address and an email address. */
const CONTACT_FILE = ".local/contact.json";

const OUTPUT = ".cloudflare/output/v1/workers/default";

function run(command, env = {}) {
  console.log(`\n> ${command}`);
  const { status } = spawnSync(command, {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (status !== 0) throw new Error(`Failed: ${command}`);
}

const git = (command) => spawnSync(`git ${command}`, { shell: true, encoding: "utf8" }).stdout.trim();
if (git("status --porcelain")) throw new Error("Commit your changes first, so that it is clear what is online.");
// A pull that failed must not put the previous version online again.
run("git fetch --quiet origin master");
if (git("rev-parse HEAD") !== git("rev-parse origin/master")) {
  throw new Error("Check out the newest commit of master first.");
}
const commit = git("rev-parse --short HEAD");

const contact = existsSync(CONTACT_FILE) ? readFileSync(CONTACT_FILE, "utf8") : "";
readContact(contact);
run("npm run build", {
  VITE_CONVEX_URL: CONVEX_URL,
  VITE_CLERK_PUBLISHABLE_KEY: CLERK_KEY,
  VITE_CONTACT: contact,
});
const files = readdirSync(`${OUTPUT}/assets/assets`);
for (const file of files.filter((name) => name.endsWith(".js"))) {
  const code = readFileSync(`${OUTPUT}/assets/assets/${file}`, "utf8");
  if (code.includes("/__local/")) throw new Error(`${file} contains the local sign-in.`);
}
mkdirSync(".local", { recursive: true });

// First of all, so that these files can be found from anywhere while the new version is on its way.
const release = files.map((name) => ({ key: name, file: `${OUTPUT}/assets/assets/${name}` }));
writeFileSync(".local/release.json", JSON.stringify(release));
const quiet = { WRANGLER_HIDE_BANNER: "true" };
run(`${WRANGLER} r2 bulk put wishlist-releases -J eu -f .local/release.json --remote -y`, quiet);

// A file of its own, because .env.local names the backend on this machine.
writeFileSync(".local/deploy.env", `CONVEX_DEPLOYMENT=prod:${CONVEX_DEPLOYMENT}\n`);
run(`npx convex deploy --env-file .local/deploy.env --message ${commit}`);

/** `cf` keeps its own sign-in. Wrangler can publish the same build once it knows the settings. */
function wranglerSettings({ name, compatibilityDate, assets, env, manifest, triggers, ...unknown }) {
  if (Object.keys(unknown).length > 0) throw new Error(`Not translated: ${Object.keys(unknown)}`);
  const settings = {
    name,
    main: `../${OUTPUT}/bundle/${manifest.mainModule}`,
    no_bundle: true,
    compatibility_date: compatibilityDate,
    routes: [{ pattern: DOMAIN, custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
    assets: { directory: `../${OUTPUT}/assets`, run_worker_first: assets.runWorkerFirst },
    ratelimits: [],
    r2_buckets: [],
    triggers: { crons: triggers.map(cronOf) },
  };
  for (const [binding, value] of Object.entries(env)) {
    if (value.type === "assets") settings.assets.binding = binding;
    else if (value.type === "rate-limit") {
      settings.ratelimits.push({ name: binding, namespace_id: value.namespace, simple: value.simple });
    } else if (value.type === "images") settings.images = { binding };
    else if (value.type === "ai") settings.ai = { binding };
    else if (value.type === "r2") {
      const { name: bucket_name, jurisdiction } = value;
      settings.r2_buckets.push({ binding, bucket_name, jurisdiction });
    } else if (value.type !== "secret") throw new Error(`Not translated: ${binding}`);
  }
  return settings;
}
function cronOf({ type, schedule }) {
  if (type !== "scheduled") throw new Error(`Not translated: ${type}`);
  return schedule;
}
const built = JSON.parse(readFileSync(`${OUTPUT}/worker.config.json`, "utf8"));
writeFileSync(".local/wrangler.json", JSON.stringify(wranglerSettings(built), null, 2));
// Anything after `npm run deploy --` goes to Wrangler. The first time, that was the secrets.
const extra = process.argv.slice(2).join(" ");
run(`${WRANGLER} deploy --config .local/wrangler.json --message ${commit} ${extra}`, quiet);

/** Asks the app itself, because a deploy that succeeds can still leave a broken page. */
async function check() {
  const page = await (await fetch(`https://${DOMAIN}/sign-in`)).text();
  // The Worker adds the domain, see worker/preview.ts.
  const file = page.replace(`"https://${DOMAIN}/preview.png"`, '"/preview.png"');
  if (file !== readFileSync(`${OUTPUT}/assets/index.html`, "utf8")) {
    return "An older version is still online.";
  }
  // A link that never existed. Only a Worker and a backend that trust each other can say so.
  const missing = await fetch(`https://${DOMAIN}/api/guest/exchange`, {
    method: "POST",
    headers: { Origin: `https://${DOMAIN}`, "X-Wishlist": "1" },
    body: JSON.stringify({ publicId: randomSecret().slice(0, 16), secret: randomSecret() }),
  });
  return missing.status === 404 ? null : `A missing link answered ${missing.status}, not 404.`;
}
console.log(`\nChecking https://${DOMAIN}`);
let problem;
for (let attempt = 0; attempt < 30; attempt++) {
  problem = await check().catch((error) => String(error.cause ?? error));
  if (!problem) break;
  await new Promise((resolve) => setTimeout(resolve, 5_000));
}
if (problem) throw new Error(problem);
console.log(`Online: ${commit}`);
if (!contact) console.log(`Without the page about privacy, because there is no ${CONTACT_FILE}.`);
const { attention } = await (await fetch(`https://${DOMAIN}/healthz`)).json();
if (attention.length > 0) console.log(`Needs attention, see docs/deployment.md: ${attention}`);
console.log(`\n${readUsage()}`);
