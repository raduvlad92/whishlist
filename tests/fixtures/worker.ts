import { vi } from "vitest";
import { servicePaths } from "../../shared/contracts.ts";
import type { Env } from "../../worker/env.ts";
import worker from "../../worker/index.ts";

export const ORIGIN = "https://wishlist.example";
const SESSION = "s".repeat(43);
const unlimited = { limit: async () => ({ success: true }) };

type Call = { path: string; body: unknown; headers: Headers };
type Options = {
  /** What Convex says. */
  answer: (call: Call) => Response | Promise<Response>;
  images?: Env["IMAGES"];
  translator?: Env["AI"]["run"];
  files?: Map<string, Uint8Array<ArrayBuffer>>;
  backups?: Map<string, string>;
  releases?: Map<string, string>;
  /** What shops say. Without it, nobody asks them for anything. */
  shop?: (url: string, init: RequestInit) => Response;
};

const CONVEX = "https://site.example";

/** Our Worker with a Convex, an image service and a bucket that do what a test wants. */
export function startWorker(options: Options) {
  const { answer, images, translator, releases, shop } = options;
  const { files = new Map(), backups = new Map() } = options;
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (shop && !url.startsWith(CONVEX)) return shop(url, init);
    const body: unknown = JSON.parse(String(init.body));
    const call = { path: new URL(url).pathname, body, headers: new Headers(init.headers) };
    calls.push(call);
    return answer(call);
  });
  const kept = new Map<string, Response>();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (name: string) => kept.get(name)?.clone(),
      put: async (name: string, response: Response) => void kept.set(name, response),
    }),
  });
  const later: Promise<unknown>[] = [];
  const env: Env = {
    ASSETS: { fetch: async () => new Response("page") },
    CONVEX_URL: "https://convex.example",
    CONVEX_SITE_URL: CONVEX,
    SERVICE_KEY_ID: "test",
    SERVICE_KEY_SECRET: "x".repeat(43),
    ADDRESS_LIMIT: unlimited,
    WRITE_LIMIT: unlimited,
    PICTURE_LIMIT: unlimited,
    IMAGES: images ?? ({} as Env["IMAGES"]),
    AI: { run: translator ?? (() => Promise.reject(new Error("There is none"))) },
    PICTURES: {
      get: async (name) => {
        const file = files.get(name);
        return file ? { body: new Response(file).body! } : null;
      },
      put: async (name, file) => files.set(name, file as Uint8Array<ArrayBuffer>),
      delete: async (names) => names.forEach((name) => files.delete(name)),
    },
    BACKUPS: { put: async (name, text) => backups.set(name, text as string) },
    RELEASES: {
      get: async (name) => {
        const file = releases?.get(name);
        return file ? { body: new Response(file).body! } : null;
      },
    },
  };
  const context = {
    waitUntil: (work: Promise<unknown>) => void later.push(work),
    passThroughOnException: () => undefined,
    props: {},
  };
  const send = async (path: string, init: RequestInit & { duplex?: "half" } = {}) => {
    const response = await worker.fetch(new Request(ORIGIN + path, init), env, context);
    await Promise.all(later);
    return response;
  };
  const headers = { Origin: ORIGIN, "X-Wishlist": "1", Cookie: `__Host-guest=${SESSION}` };
  const request = (path: string, body?: unknown) =>
    send(
      path,
      body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) },
    );
  const failures = () => calls.filter(({ path }) => path === servicePaths.failure);
  /** What the clock starts several times a day. */
  const tick = () => worker.scheduled(null, env);
  return { env, calls, files, backups, send, headers, request, failures, tick };
}
