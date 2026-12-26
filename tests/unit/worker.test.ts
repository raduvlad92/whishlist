import { afterEach, expect, test, vi } from "vitest";
import { servicePaths } from "../../shared/contracts.ts";
import { networkOf } from "../../worker/address.ts";
import { startWorker } from "../fixtures/worker.ts";

/** What the Worker does when Convex does not answer, which can't be tried in a browser. */

const setup = (answer: (path: string) => Response) =>
  startWorker({ answer: ({ path }) => answer(path) });

afterEach(() => vi.unstubAllGlobals());

test("the health check says what needs attention", async () => {
  const { request } = setup(() => Response.json({ attention: ["overdue_jobs"] }));
  const response = await request("/healthz");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, attention: ["overdue_jobs"] });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

test("asking for the health check over and over costs one call", async () => {
  const { request, calls } = setup(() => Response.json({ attention: ["open_report"] }));
  for (const path of ["/healthz", "/healthz", "/healthz?something=else"]) {
    const response = await request(path);
    expect(await response.json()).toEqual({ ok: true, attention: ["open_report"] });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
  expect(calls).toHaveLength(1);
});

test("an app that works again says so at once", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  let isBroken = true;
  const { request } = setup(() =>
    isBroken ? new Response("no", { status: 500 }) : Response.json({ attention: [] }),
  );
  expect((await request("/healthz")).status).toBe(503);
  isBroken = false;
  expect((await request("/healthz")).status).toBe(200);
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

test("a request that never ends is cut off", async () => {
  const { send, headers, calls } = setup(() => Response.json({}));
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull: (controller) => {
      sent += 1_000;
      controller.enqueue(new Uint8Array(1_000).fill(0x20));
    },
  });
  const init = { method: "POST", headers, body, duplex: "half" as const };
  expect((await send("/api/guest/exchange", init)).status).toBe(400);
  expect(sent).toBeLessThan(10_000);
  expect(calls).toEqual([]);
});

test("requests are counted by who has the connection", () => {
  expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
  expect(networkOf("unknown")).toBe("unknown");
  const home = networkOf("2001:db8:12:34:aaaa:bbbb:cccc:dddd");
  expect(home).toBe("2001:db8:12:34");
  expect(networkOf("2001:0DB8:0012:0034::1")).toBe(home);
  expect(networkOf("2001:db8:12:35::1")).not.toBe(home);
  expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
  expect(networkOf("::1")).toBe("0:0:0:0");
});
