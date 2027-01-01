import { type APIRequestContext, expect, test } from "@playwright/test";
import { randomSecret } from "../../shared/crypto.ts";
import { servicePaths } from "../../shared/contracts.ts";
import { post, seedLeo } from "../backend.ts";

/** The HTTP boundary itself. One browser engine is enough, because no page is involved. */
test.skip(({ browserName }) => browserName !== "firefox");

const origin = "http://127.0.0.1:4173";
const own = { Origin: origin, "X-Wishlist": "1" };

const send = (request: APIRequestContext, path: string, data: unknown, headers = own as object) =>
  request.post(path, { data: data as object, headers: headers as Record<string, string> });

test("writes are refused unless they come from our own page", async ({ request }) => {
  const { links } = await seedLeo();
  const attempts = [
    { "X-Wishlist": "1" },
    { Origin: origin },
    { Origin: "https://evil.example", "X-Wishlist": "1" },
    { Origin: "null", "X-Wishlist": "1" },
  ];
  for (const headers of attempts) {
    const response = await send(request, "/api/guest/exchange", links.class, headers);
    expect(response.status()).toBe(403);
    expect(response.headers()["set-cookie"]).toBeUndefined();
  }
  expect((await send(request, "/api/guest/exchange", links.class)).status()).toBe(200);
});

test("a public ID alone, or a session for another link, reads nothing", async ({ request }) => {
  const { links } = await seedLeo();
  const read = (publicId: string) => request.get(`/api/guest/lists/${publicId}`);
  expect((await read(links.class.publicId)).status()).toBe(404);

  await send(request, "/api/guest/exchange", links.class);
  expect((await read(links.class.publicId)).status()).toBe(200);

  const hidden = await read(links.family.publicId);
  const missing = await read(randomSecret().slice(0, 16));
  expect([hidden.status(), missing.status()]).toEqual([404, 404]);
  // An existing list must look exactly like one that was never there.
  const code = async (response: typeof hidden) => (await response.json()).error.code;
  expect(await code(hidden)).toBe(await code(missing));
});

test("malformed and oversized input is rejected", async ({ request }) => {
  const { links } = await seedLeo();
  for (const data of [{}, { ...links.class, extra: 1 }, { publicId: "x".repeat(10_000) }, "text"]) {
    expect((await send(request, "/api/guest/exchange", data)).status()).toBe(400);
  }
});

test("responses carry the expected protections", async ({ request }) => {
  const { links } = await seedLeo();
  const page = await request.get(`/g/${links.class.publicId}`);
  expect(page.headers()).toMatchObject({
    "content-security-policy": expect.stringContaining("default-src 'none'"),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
  });
  // The page is generic, and so is the preview that chats build from it.
  const text = await page.text();
  expect(text).toContain('<meta property="og:title" content="A list of gift ideas" />');
  for (const publicId of [links.leo.publicId, "never-existed"]) {
    expect(await (await request.get(`/g/${publicId}`)).text()).toBe(text);
  }
  const [, picture] = text.match(/<meta property="og:image" content="(http[^"]+)"/)!;
  const image = await request.get(picture!);
  expect(image.headers()).toMatchObject({
    "content-type": "image/png",
    "x-content-type-options": "nosniff",
  });

  const list = await send(request, "/api/guest/exchange", links.class);
  expect(list.headers()).toMatchObject({
    "cache-control": "no-store",
    "x-request-id": expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test("files that never change are kept, and everything says what it is", async ({ request }) => {
  const page = await request.get("/");
  const [file] = (await page.text()).match(/\/assets\/[^"]+\.js/)!;
  const script = await request.get(file);
  expect(script.headers()).toMatchObject({
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  });
  expect(page.headers()).toMatchObject({
    "cache-control": "no-cache",
    "strict-transport-security": "max-age=31536000",
    "cross-origin-resource-policy": "same-origin",
  });

  // During an update, a file can be missing for a moment. Nobody may remember that.
  const missing = await request.get("/assets/missing.js");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["cache-control"]).toBe("no-store");
  // It exists, but only the Worker adds what protects it.
  expect((await request.get("/guest")).status()).toBe(404);
});

test("the organiser app may only talk to Convex", async ({ request }) => {
  for (const path of [
    "/",
    "/sign-in",
    "/lists",
    "/lists/new",
    "/lists/anything/edit",
    "/private",
    "/private/new",
    "/account",
    "/account/deleted",
    "/save",
    "/support",
  ]) {
    const page = await request.get(path);
    expect(page.status()).toBe(200);
    const policy = page.headers()["content-security-policy"]!;
    const connect = policy.split("; ").find((rule) => rule.startsWith("connect-src"));
    expect(connect).toMatch(
      /^connect-src 'self' http:\/\/127\.0\.0\.1:\d+ ws:\/\/127\.0\.0\.1:\d+$/,
    );
  }
});

test("the mark of an organiser's browser is out of reach for scripts", async ({ request }) => {
  const mark = () => request.post("/api/owner/session", { headers: own });
  expect((await request.post("/api/owner/session")).status()).toBe(403);
  const first = await mark();
  const cookie = first.headers()["set-cookie"]!;
  expect(cookie).toMatch(/^owner=.{43}; .*HttpOnly/);
  expect(cookie).toContain("SameSite=Lax");
  const { digest } = await first.json();
  expect(cookie).not.toContain(digest);

  // It stays the same until they sign out.
  expect(await (await mark()).json()).toEqual({ digest });
  await request.delete("/api/owner/session", { headers: own });
  expect(await (await mark()).json()).not.toEqual({ digest });
});

test("a name is short, on one line and only for one's own gift", async ({ playwright }) => {
  const { links } = await seedLeo();
  const open = () => playwright.request.newContext({ baseURL: origin });
  const phone = await open();
  const list = await (await send(phone, "/api/guest/exchange", links.class)).json();
  const [{ id: wishId, view, options }] = list.wishes;
  const { publicId } = links.class;
  const choice = { publicId, wishId, view, optionId: options[0].id, requestKey: randomSecret() };
  const { receipt } = await (await send(phone, "/api/guest/reservations", choice)).json();
  const leave = async (name: unknown, context = phone) =>
    (await send(context, `/api/receipts/${receipt.id}/name`, { name })).status();
  for (const name of ["", "  ", "x".repeat(41), "Maria\nBuy this", 7]) {
    expect(await leave(name)).toBe(400);
  }
  expect(await leave("  Zoë & Tom 🎁 ")).toBe(200);
  const { receipts } = await (await phone.get("/api/receipts")).json();
  expect(receipts).toEqual([expect.objectContaining({ guestName: "Zoë & Tom 🎁" })]);

  const stranger = await open();
  expect(await leave("Eve", stranger)).toBe(404);
  await send(stranger, "/api/guest/exchange", links.class);
  expect(await leave("Eve", stranger)).toBe(404);
});

test("a report needs a link of one's own and a reason that we know", async ({ playwright }) => {
  const { links, wish } = await seedLeo();
  const open = () => playwright.request.newContext({ baseURL: origin });
  const phone = await open();
  await send(phone, "/api/guest/exchange", links.class);
  const complete = { publicId: links.class.publicId, reason: "shop_link", wishId: wish.id };
  const report = async (change: object, context = phone) =>
    (await send(context, "/api/reports", { ...complete, ...change })).status();
  expect(await report({ reason: "boring" })).toBe(400);
  expect(await report({ wishId: undefined })).toBe(400);
  // There is no room for a message that would have to be kept from the organiser.
  expect(await report({ message: "It was Maria" })).toBe(400);
  expect(await report({ wishId: "nonsense" })).toBe(404);
  expect(await report({ publicId: links.family.publicId })).toBe(404);
  expect(await report({}, await open())).toBe(404);
  expect(await report({})).toBe(200);
});

test("a private link gives a browser a session of its own, out of reach for scripts", async ({
  playwright,
}) => {
  const { links } = await seedLeo();
  const open = () => playwright.request.newContext({ baseURL: origin });
  const phone = await open();
  const list = await (await send(phone, "/api/guest/exchange", links.class)).json();
  const [{ id: wishId, view, options }] = list.wishes;
  const { publicId } = links.class;
  const choice = { publicId, wishId, view, optionId: options[0].id, requestKey: randomSecret() };
  const { receipt } = await (await send(phone, "/api/guest/reservations", choice)).json();
  const issued = await send(phone, `/api/receipts/${receipt.id}/recovery`, {});
  const { secret, expiresAt } = await issued.json();
  expect(expiresAt - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
  expect(issued.headers()["cache-control"]).toBe("no-store");

  const laptop = await open();
  // Whoever only knows the gift, and not the secret, gets nothing.
  expect((await send(laptop, `/api/receipts/${receipt.id}/recovery`, {})).status()).toBe(404);
  const use = (context: APIRequestContext, data: object, headers?: object) =>
    send(context, "/api/recovery/exchange", { requestKey: randomSecret(), ...data }, headers);
  expect((await use(laptop, { secret }, { "X-Wishlist": "1" })).status()).toBe(403);
  expect((await use(laptop, { secret: secret.slice(1) })).status()).toBe(400);
  expect((await use(laptop, { secret: randomSecret() })).status()).toBe(404);
  const used = await use(laptop, { secret });
  expect(await used.json()).toEqual({});
  expect(used.headers()["set-cookie"]).toMatch(/^guest=.{43}; .*HttpOnly.*SameSite=Lax/);
  expect((await (await laptop.get("/api/receipts")).json()).receipts).toHaveLength(1);
  expect((await use(await open(), { secret })).status()).toBe(404);
});

test("a browser that keeps sending changes is slowed down, and others are not", async ({
  playwright,
}) => {
  const { links } = await seedLeo();
  const open = async () => {
    const context = await playwright.request.newContext({ baseURL: origin });
    await send(context, "/api/guest/exchange", links.class);
    return context;
  };
  const change = (context: APIRequestContext) =>
    send(context, "/api/receipts/unknown/change", {
      action: "release",
      revision: 1,
      requestKey: randomSecret(),
    });

  const eager = await open();
  const responses = [];
  for (let i = 0; i < 45; i++) responses.push(await change(eager));
  const slowed = responses.find((response) => response.status() === 429);
  expect(slowed?.headers()["retry-after"]).toBe("60");
  expect((await slowed!.json()).error.code).toBe("too_many");
  expect((await change(await open())).status()).toBe(404);
});

test("Convex refuses callers that are not our Worker", async () => {
  const { links } = await seedLeo();
  const body = JSON.stringify({ publicId: links.class.publicId, sessionDigest: "a".repeat(43) });
  for (const path of Object.values(servicePaths)) {
    expect((await post(path, body)).status).toBe(401);
    expect((await post(path, body, { Authorization: "Bearer nonsense" })).status).toBe(401);
  }
});

test("the health check reaches the backend and names nothing private", async ({ request }) => {
  const response = await request.get("/healthz");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true, attention: expect.any(Array) });
});
