import type { Env } from "./env.ts";

/**
 * A new version takes some seconds to reach all of Cloudflare. Until then, a page from one place
 * can ask another one for files that it doesn't have yet, or not any more. The same happens to a
 * page that somebody opened days ago. Cloudflare sends us every request for a file that is not part
 * of its version, and scripts/deploy.mjs keeps the files of all versions here.
 */

const TYPES: Record<string, string> = {
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  woff2: "font/woff2",
};

/** Null if no version ever had such a file, or only a very old one. */
export async function findReleased({ RELEASES }: Env, name: string) {
  const type = TYPES[name.split(".").at(-1)!];
  const file = type && (await RELEASES.get(name));
  return file ? { body: file.body, type } : null;
}
