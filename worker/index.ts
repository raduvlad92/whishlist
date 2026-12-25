import { type Context, Hono } from "hono";
import type { z } from "zod";
import {
  type ErrorBody,
  type ErrorCode,
  changeRequest,
  exchangeRequest,
  type ListView,
  type Receipt,
  reserveRequest,
  servicePaths,
} from "../shared/contracts.ts";
import { randomSecret, sha256 } from "../shared/crypto.ts";
import { callConvex, type ConvexReply } from "./convex.ts";
import type { Env } from "./env.ts";
import {
  extendSession,
  forgetOwner,
  markOwner,
  ownerDigest,
  sessionDigest,
  storeSession,
} from "./session.ts";

type App = { Bindings: Env; Variables: { requestId: string } };
type Ctx = Context<App>;

const MAX_BODY_BYTES = 4_096;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const contentSecurityPolicy = (connect: string[] = []) =>
  [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    `connect-src ${["'self'", ...connect].join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

const app = new Hono<App>();

app.use(async (c, next) => {
  const url = new URL(c.req.url);
  if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) {
    url.protocol = "https:";
    return c.redirect(url.href, 308);
  }
  c.set("requestId", crypto.randomUUID());
  await next();
  c.header("X-Request-Id", c.get("requestId"));
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
});

function fail(c: Ctx, status: 400 | 403 | 404 | 409 | 429 | 503, code: ErrorCode) {
  return c.json<ErrorBody>({ error: { code, requestId: c.get("requestId") } }, status);
}

function tooMany(c: Ctx) {
  c.header("Retry-After", "60");
  return fail(c, 429, "too_many");
}

app.get("/healthz", (c) => c.json({ ok: true }));

async function servePage(c: Ctx, asset: string, policy: string) {
  const page = await c.env.ASSETS.fetch(new URL(asset, c.req.url));
  const response = new Response(page.body, page);
  response.headers.set("Cache-Control", "no-cache");
  // The development server injects inline scripts, which the policy would block.
  if (!import.meta.env.DEV) response.headers.set("Content-Security-Policy", policy);
  return response;
}

/**
 * The guest page is the same for every link, and is served without checking that the link exists.
 * The secret is in the part of the address that browsers never send, so the page has to hand it
 * over itself.
 */
app.on("GET", ["/g/:publicId", "/my-gifts"], async (c) => {
  const response = await servePage(c, "/guest", contentSecurityPolicy());
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
});

/** The organiser app. It talks to Convex over a WebSocket, so it needs both kinds of address. */
app.on("GET", ["/", "/lists", "/lists/*", "/private", "/private/*", "/sign-in"], (c) => {
  const convex = [c.env.CONVEX_URL, c.env.CONVEX_URL.replace(/^http/, "ws")];
  return servePage(c, "/", contentSecurityPolicy(convex));
});

/**
 * Cookies travel with requests that other sites trigger, so writes must prove they came from our
 * own page. Browsers set `Origin` themselves and ask permission before sending a custom header
 * across sites, which we never grant.
 */
app.use("/api/*", async (c, next) => {
  if (c.req.method !== "GET") {
    const sameOrigin = c.req.header("Origin") === new URL(c.req.url).origin;
    if (!sameOrigin || c.req.header("X-Wishlist") !== "1") return fail(c, 403, "forbidden");
  }
  await next();
  c.header("Cache-Control", "no-store");
});

app.use("/api/*", async (c, next) => {
  const { success } = await c.env.ADDRESS_LIMIT.limit({
    key: c.req.header("CF-Connecting-IP") ?? "unknown",
  });
  if (!success) return tooMany(c);
  await next();
});

async function readBody<Schema extends z.ZodType>(
  c: Ctx,
  schema: Schema,
): Promise<z.infer<Schema> | null> {
  const text = await c.req.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function passOn<T>(c: Ctx, reply: ConvexReply<T>, succeed: (body: T) => object) {
  if (reply.status === 200) return c.json(succeed(reply.body));
  if (reply.status === 503) return fail(c, 503, "temporary");
  return fail(c, reply.status, reply.code as ErrorCode);
}

app.post("/api/guest/exchange", async (c) => {
  const input = await readBody(c, exchangeRequest);
  if (!input) return fail(c, 400, "invalid");
  const freshToken = randomSecret();
  const reply = await callConvex<{
    usesFreshSession: boolean;
    sessionExpiresAt: number;
    list: ListView;
  }>(c.env, servicePaths.exchange, {
    publicId: input.publicId,
    secretDigest: await sha256(input.secret),
    sessionDigest: await sessionDigest(c),
    freshSessionDigest: await sha256(freshToken),
    ownerDigest: await ownerDigest(c),
  });
  return passOn(c, reply, ({ usesFreshSession, sessionExpiresAt, list }) => {
    if (usesFreshSession) storeSession(c, freshToken, sessionExpiresAt);
    else extendSession(c, sessionExpiresAt);
    return list;
  });
});

app.get("/api/guest/lists/:publicId", (c) => read<ListView>(c, servicePaths.list));
app.get("/api/guest/lists/:publicId/version", (c) => read<{ marker: string }>(c, servicePaths.version));

async function read<T extends object>(c: Ctx, path: string) {
  const digest = await sessionDigest(c);
  if (!digest) return fail(c, 404, "unavailable");
  const input = {
    publicId: c.req.param("publicId"),
    sessionDigest: digest,
    ownerDigest: await ownerDigest(c),
  };
  return passOn(c, await callConvex<T>(c.env, path, input), (body) => body);
}

/** An organiser agrees to see what is covered on their own list. */
app.post("/api/guest/lists/:publicId/reveal", async (c) => {
  const digest = await ownerDigest(c);
  if (!digest) return fail(c, 404, "unavailable");
  const input = { publicId: c.req.param("publicId"), ownerDigest: digest };
  return passOn(c, await callConvex<object>(c.env, servicePaths.reveal, input), (body) => body);
});

/** The app registers the digest with Convex itself, where the organiser is signed in. */
app.post("/api/owner/session", async (c) => c.json({ digest: await markOwner(c) }));
app.delete("/api/owner/session", (c) => {
  forgetOwner(c);
  return c.json({});
});

/**
 * Carries out a guest's change. The request key makes a second attempt safe even if the first one
 * went through unnoticed.
 */
async function write<T extends object>(
  c: Ctx,
  path: string,
  input: object,
  succeed: (body: T) => object,
) {
  const digest = await sessionDigest(c);
  if (!digest) return fail(c, 404, "unavailable");
  if (!(await c.env.WRITE_LIMIT.limit({ key: digest })).success) return tooMany(c);
  const attempt = () => callConvex<T>(c.env, path, { ...input, sessionDigest: digest });
  let reply = await attempt();
  if (reply.status === 503) reply = await attempt();
  return passOn(c, reply, succeed);
}

app.post("/api/guest/reservations", async (c) => {
  const input = await readBody(c, reserveRequest);
  if (!input) return fail(c, 400, "invalid");
  return write<{ receipt: Receipt; sessionExpiresAt: number }>(
    c,
    servicePaths.reserve,
    input,
    ({ receipt, sessionExpiresAt }) => {
      extendSession(c, sessionExpiresAt);
      return { receipt };
    },
  );
});

app.get("/api/receipts", async (c) => {
  const digest = await sessionDigest(c);
  if (!digest) return c.json({ receipts: [] });
  const input = { sessionDigest: digest };
  const reply = await callConvex<{ receipts: Receipt[] }>(c.env, servicePaths.receipts, input);
  return passOn(c, reply, (body) => body);
});

app.post("/api/receipts/:receiptId/change", async (c) => {
  const input = await readBody(c, changeRequest);
  if (!input) return fail(c, 400, "invalid");
  const change = { ...input, receiptId: c.req.param("receiptId") };
  return write<{ receipt: Receipt }>(c, servicePaths.change, change, (body) => body);
});

app.notFound((c) => fail(c, 404, "unavailable"));
app.onError((error, c) => {
  // The message could quote guest input, so log only the kind of error.
  console.error(JSON.stringify({ event: "unhandled", name: error.name, requestId: c.get("requestId") }));
  return fail(c, 503, "temporary");
});

export default app;
