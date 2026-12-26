import { afterEach, expect, test, vi } from "vitest";
import { servicePaths } from "../../shared/contracts.ts";
import worker from "../../worker/index.ts";

/** What the Worker does when Convex does not answer, which can't be tried in a browser. */

const ORIGIN = "https://wishlist.example";
const SESSION = "s".repeat(43);
const unlimited = { limit: async () => ({ success: true }) };

function setup(answer: (path: string, body: unknown) => Response | Promise<Response>) {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body: unknown = JSON.parse(String(init.body));
    calls.push({ path, body });
    return answer(path, body);
  });
  const later: Promise<unknown>[] = [];
  const env = {
    ASSETS: { fetch: async () => new Response("page") },
    CONVEX_URL: "https://convex.example",
    CONVEX_SITE_URL: "https://site.example",
    SERVICE_KEY_ID: "test",
    SERVICE_KEY_SECRET: "x".repeat(43),
    ADDRESS_LIMIT: unlimited,
    WRITE_LIMIT: unlimited,
  };
  const context = {
    waitUntil: (work: Promise<unknown>) => void later.push(work),
    passThroughOnException: () => undefined,
    props: {},
  };
  const request = async (path: string, body?: unknown) => {
    const headers = {
      Origin: ORIGIN,
      "X-Wishlist": "1",
      Cookie: `__Host-guest=${SESSION}`,
    };
    const init =
      body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) };
    const response = await worker.request(ORIGIN + path, init, env, context);
    await Promise.all(later);
    return response;
  };
  const failures = () => calls.filter(({ path }) => path === servicePaths.failure);
  return { calls, request, failures };
}

afterEach(() => vi.unstubAllGlobals());

test("the health check says what needs attention", async () => {
  const { request } = setup(() => Response.json({ attention: ["overdue_jobs"] }));
  const response = await request("/healthz");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, attention: ["overdue_jobs"] });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

test("without an answer from Convex, the health check fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { request, failures } = setup(() => new Response("no", { status: 500 }));
  const response = await request("/healthz");
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ ok: false, attention: [] });
  // Whoever watches asks again anyway.
  expect(failures()).toEqual([]);
});

test("a guest without an answer is recorded, but not what they wanted", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { request, failures } = setup((path) =>
    path === servicePaths.failure ? Response.json(null) : new Response("no", { status: 500 }),
  );
  const list = await request("/api/guest/lists/secret-public-id/version");
  const change = { action: "release", revision: 1, requestKey: "k".repeat(20) };
  const receipt = await request("/api/receipts/secret-receipt-id/change", change);
  expect([list.status, receipt.status]).toEqual([503, 503]);
  const ids = [list, receipt].map((response) => response.headers.get("X-Request-Id"));
  expect(failures().map(({ body }) => body)).toEqual([
    { requestId: ids[0], route: "GET /api/guest/lists/…/version" },
    { requestId: ids[1], route: "POST /api/receipts/…/change" },
  ]);
});

test("a refusal is not a failure", async () => {
  const { request, failures } = setup(() =>
    Response.json({ error: { code: "unavailable" } }, { status: 404 }),
  );
  expect((await request("/api/guest/lists/some-public-id")).status).toBe(404);
  expect(failures()).toEqual([]);
});

test("a guest hears that everything is switched off, and nothing is logged", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { request } = setup(() => Response.json({ error: { code: "paused" } }, { status: 503 }));
  const response = await request("/api/guest/lists/some-public-id");
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "paused" } });
  expect(log).not.toHaveBeenCalled();
});
