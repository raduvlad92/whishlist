import { type Context, Hono, type MiddlewareHandler } from "hono";
import type { z } from "zod";
import { readContact } from "../shared/contact.ts";
import {
  adjustRequest,
  askRequest,
  type ErrorBody,
  type ErrorCode,
  changeRequest,
  exchangeRequest,
  type ListView,
  type MailReply,
  mailRequest,
  type MyGifts,
  nameRequest,
  ownTranslationRequest,
  pledgeRequest,
  type PrivateLink,
  type Receipt,
  recoverRequest,
  reportRequest,
  reserveRequest,
  servicePaths,
  takePictureCall,
  translationRequest,
} from "../shared/contracts.ts";
import { randomSecret, sha256 } from "../shared/crypto.ts";
import type { Health } from "../shared/health.ts";
import { isLanguage, type Language, preferredLanguage } from "../shared/languages.ts";
import { isPictureSize, type Picture } from "../shared/pictures.ts";
import type { Next, Taken } from "../shared/translations.ts";
import { networkOf } from "./address.ts";
import { backUp } from "./backup.ts";
import { readBytes } from "./body.ts";
import { callConvex, type ConvexReply } from "./convex.ts";
import type { Env } from "./env.ts";
import {
  fetchFile,
  load,
  makeCopies,
  type Processed,
  readFile,
  type Refusal,
  store,
  sweep,
} from "./pictures.ts";
import { guestPolicy, ownerPolicy, privacyPolicy } from "./policy.ts";
import { addPreview } from "./preview.ts";
import { findReleased } from "./releases.ts";
import {
  extendSession,
  forgetOwner,
  markOwner,
  ownerDigest,
  sessionDigest,
  storeSession,
} from "./session.ts";
import { translate } from "./translate.ts";

type App = { Bindings: Env; Variables: { requestId: string } };
type Ctx = Context<App>;

const MAX_BODY_BYTES = 4_096;
/** To get a picture from a shop. */
const PICTURE_TIMEOUT_MS = 9_000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const app = new Hono<App>();

app.use(async (c, next) => {
  const url = new URL(c.req.url);
  if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) {
    url.protocol = "https:";
    return c.redirect(url.href, 308);
  }
  c.set("requestId", crypto.randomUUID());
  await next();
  // Kept so that several of them are noticed, see convex/health.ts.
  if (c.res.status === 503 && c.req.path.startsWith("/api/")) {
    c.executionCtx.waitUntil(callConvex(c.env, servicePaths.failure, describeFailure(c)));
  }
  c.header("X-Request-Id", c.get("requestId"));
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Strict-Transport-Security", "max-age=31536000");
  // Other sites on the same domain would be sent our cookies, but can't use what comes back.
  c.header("Cross-Origin-Resource-Policy", "same-origin");
});

type FailureStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 503;
function fail(c: Ctx, status: FailureStatus, code: ErrorCode) {
  return c.json<ErrorBody>({ error: { code, requestId: c.get("requestId") } }, status);
}

function tooMany(c: Ctx) {
  c.header("Retry-After", "60");
  return fail(c, 429, "too_many");
}

/** The address without anything that says which list, gift or picture it was about. */
function describeFailure(c: Ctx) {
  const path = c.req.path.replace(/\/(lists|receipts|pictures)\/[^/]+/g, "/$1/…");
  return { requestId: c.get("requestId"), route: `${c.req.method} ${path}`.slice(0, 100) };
}

async function servePage(c: Ctx, asset: string, policy: string) {
  const page = await c.env.ASSETS.fetch(new URL(asset, c.req.url));
  const response = new Response(addPreview(await page.text(), c.req.url), page);
  // These describe the file as it was.
  for (const name of ["Content-Length", "ETag"]) response.headers.delete(name);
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
  const response = await servePage(c, "/guest", guestPolicy);
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
});

/** What happens to people's data, once it is known who runs the app. */
app.get("/privacy", async (c) => {
  if (!readContact(import.meta.env.VITE_CONTACT)) return c.notFound();
  return servePage(c, "/privacy", privacyPolicy);
});

/** The organiser app. */
const serveOwner = (c: Ctx) =>
  servePage(c, "/", ownerPolicy(c.env.CONVEX_URL, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY));
const ownerPages = [
  "/",
  "/lists",
  "/lists/*",
  "/private",
  "/private/*",
  "/account",
  "/account/*",
  "/save",
  "/sign-in",
  "/support",
];
app.on("GET", ownerPages, serveOwner);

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

const addressOf = (c: Ctx) => networkOf(c.req.header("CF-Connecting-IP") ?? "unknown");

const limitAddress: MiddlewareHandler<App> = async (c, next) => {
  const isPicture = c.req.method === "GET" && c.req.path.includes("/pictures/");
  const limiter = isPicture ? c.env.PICTURE_LIMIT : c.env.ADDRESS_LIMIT;
  const { success } = await limiter.limit({ key: addressOf(c) });
  if (!success) return tooMany(c);
  await next();
};
app.use("/api/*", limitAddress);
app.use("/service/*", limitAddress);
app.use("/healthz", limitAddress);
app.use("/assets/*", limitAddress);

/** Only for files that are not in this version. Cloudflare serves all others by itself. */
app.get("/assets/:name", async (c) => {
  const file = await findReleased(c.env, c.req.param("name"));
  if (!file) return c.notFound();
  return c.body(file.body, 200, {
    "Content-Type": file.type,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
});

/**
 * For whoever watches the app from outside, see .github/workflows/watch.yml. Anyone can ask, and
 * every call to Convex counts towards what we may use in a month. So a good answer is kept for a
 * minute, and nobody can use that up here.
 */
app.get("/healthz", async (c) => {
  // Without whatever else is in the address, which could be different every time.
  const name = new URL("/healthz", c.req.url).href;
  const kept = await caches.open("health");
  const known = await kept.match(name);
  if (known) return c.json<Health>(await known.json(), 200, { "Cache-Control": "no-store" });
  const reply = await callConvex<Pick<Health, "attention">>(c.env, servicePaths.health, {});
  c.header("Cache-Control", "no-store");
  if (reply.status !== 200) return c.json<Health>({ ok: false, attention: [] }, 503);
  const health: Health = { ok: true, attention: reply.body.attention };
  const headers = { "Cache-Control": "max-age=60" };
  await kept.put(name, Response.json(health, { headers }));
  return c.json(health);
});

async function readBody<Schema extends z.ZodType>(
  c: Ctx,
  schema: Schema,
): Promise<z.infer<Schema> | null> {
  const bytes = await readBytes(c.req.raw, MAX_BODY_BYTES);
  if (!bytes) return null;
  try {
    const result = schema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function passOn<T>(c: Ctx, reply: ConvexReply<T>, succeed: (body: T) => object) {
  if (reply.status === 200) return c.json(succeed(reply.body));
  return fail(c, reply.status, reply.code as ErrorCode);
}

/** Trades the secret of a link for permission, in a browser that may not have a session yet. */
async function admit<T extends object>(
  c: Ctx,
  path: string,
  secret: string,
  input: object,
  succeed: (body: T) => object,
) {
  const freshToken = randomSecret();
  type Admitted = T & { usesFreshSession: boolean; sessionExpiresAt: number };
  const reply = await callConvex<Admitted>(c.env, path, {
    ...input,
    secretDigest: await sha256(secret),
    sessionDigest: await sessionDigest(c),
    freshSessionDigest: await sha256(freshToken),
  });
  return passOn(c, reply, (body) => {
    if (body.usesFreshSession) storeSession(c, freshToken, body.sessionExpiresAt);
    else extendSession(c, body.sessionExpiresAt);
    return succeed(body);
  });
}

/** Convex decides between what they chose, what the link suggests and what their browser prefers. */
const readerOf = (c: Ctx, language: unknown) => ({
  language: isLanguage(language) ? language : null,
  preferred: preferredLanguage(c.req.header("Accept-Language")),
});

app.post("/api/guest/exchange", async (c) => {
  const input = await readBody(c, exchangeRequest);
  if (!input) return fail(c, 400, "invalid");
  const visit = {
    publicId: input.publicId,
    ownerDigest: await ownerDigest(c),
    ...readerOf(c, input.language),
  };
  return admit<{ list: ListView }>(
    c,
    servicePaths.exchange,
    input.secret,
    visit,
    ({ list }) => list,
  );
});

app.post("/api/recovery/exchange", async (c) => {
  const input = await readBody(c, recoverRequest);
  if (!input) return fail(c, 400, "invalid");
  const { secret, requestKey } = input;
  return admit(c, servicePaths.recover, secret, { requestKey }, () => ({}));
});

app.get("/api/guest/lists/:publicId", (c) =>
  read<ListView>(c, servicePaths.list, readerOf(c, c.req.query("language"))),
);
app.get("/api/guest/lists/:publicId/version", (c) =>
  read<{ marker: string }>(c, servicePaths.version),
);

async function visitOf(c: Ctx) {
  const digest = await sessionDigest(c);
  const publicId = c.req.param("publicId");
  return digest && { publicId, sessionDigest: digest, ownerDigest: await ownerDigest(c) };
}

async function read<T extends object>(c: Ctx, path: string, reader: object = {}) {
  const visit = await visitOf(c);
  if (!visit) return fail(c, 404, "unavailable");
  const reply = await callConvex<T>(c.env, path, { ...visit, ...reader });
  return passOn(c, reply, (body) => body);
}

/** A page asks for this after it has shown the originals, and then looks for what is new. */
app.post("/api/guest/lists/:publicId/translation", async (c) => {
  const input = await readBody(c, translationRequest);
  if (!input) return fail(c, 400, "invalid");
  const visit = await visitOf(c);
  if (!visit) return fail(c, 404, "unavailable");
  const key = `translate:${visit.sessionDigest}`;
  if (!(await c.env.WRITE_LIMIT.limit({ key })).success) return tooMany(c);
  const taken = await callConvex<Taken>(c.env, servicePaths.takeTexts, { ...visit, ...input });
  return translateTaken(c, taken, input.language);
});

/** The same for the ideas of an organiser. */
app.post("/api/translations", async (c) => {
  const signIn = c.req.header("Authorization");
  if (!signIn) return fail(c, 401, "signed_out");
  const input = await readBody(c, ownTranslationRequest);
  if (!input) return fail(c, 400, "invalid");
  const taken = await callConvex<Taken>(c.env, servicePaths.takeOwnTexts, input, signIn);
  return translateTaken(c, taken, input.language);
});

/** Convex keeps what comes out of this, for everyone who reads these ideas in that language. */
async function translateTaken(c: Ctx, taken: ConvexReply<Taken>, language: Language) {
  if (taken.status !== 200) return fail(c, taken.status, taken.code as ErrorCode);
  const { ideas, next } = taken.body;
  if (ideas.length === 0) return c.json<{ next: Next }>({ next });
  const work = translate(c.env, ideas, language).then((finished) =>
    callConvex<null>(c.env, servicePaths.finishTexts, finished),
  );
  // Goes on even if whoever asked has left, because the next one wants to read them as well.
  c.executionCtx.waitUntil(work);
  return passOn(c, await work, () => ({ next }));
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

/** Takes on a gift, or a part of one. */
async function take(c: Ctx, path: string, schema: typeof reserveRequest | typeof pledgeRequest) {
  const input = await readBody(c, schema);
  if (!input) return fail(c, 400, "invalid");
  type Taken = { receipt: Receipt; sessionExpiresAt: number };
  return write<Taken>(c, path, input, ({ receipt, sessionExpiresAt }) => {
    extendSession(c, sessionExpiresAt);
    return { receipt };
  });
}
app.post("/api/guest/reservations", (c) => take(c, servicePaths.reserve, reserveRequest));
app.post("/api/guest/pledges", (c) => take(c, servicePaths.pledge, pledgeRequest));

app.get("/api/receipts", async (c) => {
  const { language, preferred } = readerOf(c, c.req.query("language"));
  const input = {
    sessionDigest: await sessionDigest(c),
    language: language ?? preferred ?? "en",
  };
  const reply = await callConvex<MyGifts>(c.env, servicePaths.receipts, input);
  return passOn(c, reply, (body) => body);
});

async function edit(
  c: Ctx,
  path: string,
  schema: typeof changeRequest | typeof adjustRequest | typeof nameRequest,
) {
  const input = await readBody(c, schema);
  if (!input) return fail(c, 400, "invalid");
  const change = { ...input, receiptId: c.req.param("receiptId") };
  return write<{ receipt: Receipt }>(c, path, change, (body) => body);
}
app.post("/api/receipts/:receiptId/change", (c) => edit(c, servicePaths.change, changeRequest));
app.post("/api/receipts/:receiptId/pledge", (c) => edit(c, servicePaths.adjust, adjustRequest));
app.post("/api/receipts/:receiptId/name", (c) => edit(c, servicePaths.name, nameRequest));

/** Makes a private link to one gift. Only this answer ever contains its secret. */
app.post("/api/receipts/:receiptId/recovery", async (c) => {
  const secret = randomSecret();
  const input = { receiptId: c.req.param("receiptId"), secretDigest: await sha256(secret) };
  return write<{ expiresAt: number }>(
    c,
    servicePaths.issue,
    input,
    ({ expiresAt }): PrivateLink => ({ secret, expiresAt }),
  );
});

/** Everything about emails for one gift. */
app.post("/api/receipts/:receiptId/mail", async (c) => {
  const request = await readBody(c, mailRequest);
  if (!request) return fail(c, 400, "invalid");
  const input = { receiptId: c.req.param("receiptId"), request };
  return write<MailReply>(c, servicePaths.mail, input, (body) => body);
});

/** For a browser without the gift, and usually without a session to count its attempts by. */
app.post("/api/recovery/request", async (c) => {
  const input = await readBody(c, askRequest);
  if (!input) return fail(c, 400, "invalid");
  const key = `ask:${addressOf(c)}`;
  if (!(await c.env.WRITE_LIMIT.limit({ key })).success) return tooMany(c);
  return passOn(c, await callConvex<object>(c.env, servicePaths.ask, input), () => ({}));
});

app.post("/api/reports", async (c) => {
  const input = await readBody(c, reportRequest);
  if (!input) return fail(c, 400, "invalid");
  return write<object>(c, servicePaths.report, input, () => ({}));
});

const refusalStatus = { not_a_picture: 415, too_big: 413, temporary: 503 } as const;
const refusePicture = (c: Ctx, refusal: Refusal) => fail(c, refusalStatus[refusal], refusal);

/**
 * Takes in a picture, before it belongs to anything. Convex knows about it before there is a file,
 * so whatever goes wrong here, the next sweep finds what is left of it.
 */
app.post("/api/pictures", async (c) => {
  const signIn = c.req.header("Authorization");
  if (!signIn) return fail(c, 401, "signed_out");
  type Begun = { pictureId: string; key: string };
  const begun = await callConvex<Begun>(c.env, servicePaths.beginPicture, {}, signIn);
  if (begun.status !== 200) return fail(c, begun.status, begun.code as ErrorCode);
  const { pictureId, key } = begun.body;

  const file = await readFile(c.req.raw);
  if (!file) return refusePicture(c, "too_big");
  const made = await makeCopies(c.env.IMAGES, file);
  if (typeof made === "string") return refusePicture(c, made);
  return keepPicture(c, pictureId, key, made);
});

async function keepPicture(c: Ctx, pictureId: string, key: string, made: Processed) {
  const { copies, ...size } = made;
  await store(c.env, key, copies);
  const finished = { pictureId, ...size };
  const reply = await callConvex<Picture>(c.env, servicePaths.finishPicture, finished);
  return passOn(c, reply, (picture) => picture);
}

/**
 * Convex calls this to have a picture fetched from a shop, see convex/jobs/shopPictures.ts. Anyone
 * can, but all it does is to ask Convex where that picture is, and Convex answers once at most.
 */
app.post("/service/pictures", async (c) => {
  const input = await readBody(c, takePictureCall);
  if (!input) return fail(c, 400, "invalid");
  type Wanted = { key: string; from: string[] };
  const wanted = await callConvex<Wanted>(c.env, servicePaths.takePicture, input);
  if (wanted.status !== 200) return fail(c, wanted.status, wanted.code as ErrorCode);
  const { key, from } = wanted.body;
  // For all of them together, because Convex is waiting.
  const signal = AbortSignal.timeout(PICTURE_TIMEOUT_MS);
  for (const address of from) {
    const file = await fetchFile(address, signal);
    const made = file && (await makeCopies(c.env.IMAGES, file));
    if (made === "temporary") return refusePicture(c, made);
    if (made && typeof made !== "string") return keepPicture(c, input.pictureId, key, made);
  }
  return refusePicture(c, "not_a_picture");
});

app.get("/api/pictures/:pictureId/:size", (c) => {
  const signIn = c.req.header("Authorization");
  if (!signIn) return fail(c, 401, "signed_out");
  const input = { pictureId: c.req.param("pictureId") };
  return sendPicture(c, servicePaths.ownPicture, input, signIn);
});

app.get("/api/guest/lists/:publicId/pictures/:pictureId/:size", async (c) => {
  const digest = await sessionDigest(c);
  if (!digest) return fail(c, 404, "unavailable");
  const { publicId, pictureId } = c.req.param();
  const input = { publicId, pictureId, sessionDigest: digest };
  return sendPicture(c, servicePaths.guestPicture, input);
});

/** Convex decides about every single request, so a link that was turned off shows no pictures. */
async function sendPicture(c: Ctx, path: string, input: object, signIn?: string) {
  const size = c.req.param("size") ?? "";
  if (!isPictureSize(size)) return fail(c, 404, "unavailable");
  const reply = await callConvex<{ key: string }>(c.env, path, input, signIn);
  if (reply.status !== 200) return fail(c, reply.status, reply.code as ErrorCode);
  const file = await load(c.env, reply.body.key, size);
  if (!file) return fail(c, 404, "unavailable");
  return c.body(file, 200, {
    "Content-Type": "image/webp",
    // For someone who opens the address of a picture by itself.
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
}

app.notFound(async (c) => {
  // Someone who mistyped an address gets a page that says so, and everything else gets an error.
  const isPage = c.req.method === "GET" && c.req.header("Accept")?.includes("text/html");
  if (!isPage || c.req.path.startsWith("/api/")) {
    // During an update, a file can be missing for a moment. Nobody may remember that.
    c.header("Cache-Control", "no-store");
    return fail(c, 404, "unavailable");
  }
  const page = await serveOwner(c);
  return new Response(page.body, { status: 404, headers: page.headers });
});
app.onError((error, c) => {
  // The message could quote guest input, so log only the kind of error.
  console.error(
    JSON.stringify({ event: "unhandled", name: error.name, requestId: c.get("requestId") }),
  );
  return fail(c, 503, "temporary");
});

export default {
  fetch: app.fetch,
  /** Several times a day, see cloudflare.config.ts. */
  scheduled: async (_: unknown, env: Env): Promise<void> => {
    // Whatever goes wrong with one of them must not end the other.
    const results = await Promise.allSettled([sweep(env), backUp(env)]);
    for (const result of results) if (result.status === "rejected") throw result.reason;
  },
};
