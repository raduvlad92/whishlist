import { afterEach, expect, test, vi } from "vitest";
import { servicePaths } from "../../shared/contracts.ts";
import { MAX_PICTURE_BYTES } from "../../shared/pictures.ts";
import type { Env, Images } from "../../worker/env.ts";
import { pngFile, webpFile } from "../fixtures/files.ts";
import { startWorker } from "../fixtures/worker.ts";

/** What the Worker does with the files of pictures. Convex and the image service are made up. */

afterEach(() => vi.unstubAllGlobals());

const KEY = "secret-key";
const COPY = webpFile([
  ["VP8X", [0x08, 0, 0, 0, 9, 0, 0, 9, 0, 0]],
  ["VP8 ", [1, 2, 3, 4]],
  ["EXIF", "Maria Rossi"],
]);

type Info = Awaited<ReturnType<Images["info"]>>;
const failing = (code: number) => Object.assign(new Error("No"), { name: "ImagesError", code });

/** Answers like the real service did when we tried it, see docs/implementation-plan.md. */
function imageService(original: Info, problem?: number) {
  const made: unknown[] = [];
  const images: Images = {
    info: async (file) => {
      const [first] = new Uint8Array(await new Response(file).arrayBuffer());
      return first === "R".charCodeAt(0)
        ? { format: "image/webp", width: 960, height: 720 }
        : original;
    },
    input: () => {
      const input: ReturnType<Images["input"]> = {
        transform: (options) => {
          made.push(options);
          return input;
        },
        output: async (options) => {
          if (problem) throw failing(problem);
          made.push(options);
          return { response: () => new Response(COPY) };
        },
      };
      return input;
    },
  };
  return { images, made };
}

const refusal = (status: number, code: string) => Response.json({ error: { code } }, { status });

function withPictures(
  original: Info = { format: "image/png", width: 4000, height: 3000 },
  problem?: number,
) {
  const service = imageService(original, problem);
  const answers: Record<string, () => Response> = {
    [servicePaths.beginPicture]: () => Response.json({ pictureId: "picture", key: KEY }),
    [servicePaths.finishPicture]: () => Response.json({ id: "picture", width: 960, height: 720 }),
    [servicePaths.ownPicture]: () => Response.json({ key: KEY }),
    [servicePaths.guestPicture]: () => Response.json({ key: KEY }),
    [servicePaths.failure]: () => Response.json(null),
  };
  const context = startWorker({
    images: service.images,
    answer: ({ path }) => answers[path]!(),
  });
  const upload = async (body: BodyInit = pngFile(4, 3), extra: object = {}) => {
    const headers = { ...context.headers, Authorization: "Bearer sign-in", ...extra };
    const init = { method: "POST", headers, body, duplex: "half" as const };
    const response = await context.send("/api/pictures", init);
    return { status: response.status, body: await response.json() };
  };
  const paths = () => context.calls.map(({ path }) => path);
  return { ...context, ...service, answers, upload, paths };
}
const refused = (status: number, code: string) => ({
  status,
  body: { error: { code, requestId: expect.any(String) } },
});

test("two small copies are kept, without anything but the picture", async () => {
  const { upload, files, calls, made } = withPictures();
  expect(await upload()).toEqual({
    status: 200,
    body: { id: "picture", width: 960, height: 720 },
  });
  const clean = webpFile([
    ["VP8X", [0, 0, 0, 0, 9, 0, 0, 9, 0, 0]],
    ["VP8 ", [1, 2, 3, 4]],
  ]);
  expect([...files]).toEqual([
    [`${KEY}/large`, clean],
    [`${KEY}/small`, clean],
  ]);
  const format = { format: "image/webp", quality: 80, anim: false };
  expect(made).toEqual(
    expect.arrayContaining([
      { width: 960, height: 960, fit: "scale-down" },
      { width: 240, height: 240, fit: "scale-down" },
      format,
      format,
    ]),
  );
  expect(calls.map(({ path, body }) => [path, body])).toEqual([
    [servicePaths.beginPicture, {}],
    [
      servicePaths.finishPicture,
      { pictureId: "picture", width: 960, height: 720, bytes: 2 * clean.length },
    ],
  ]);
  // Convex has to know who is asking. By the end of a slow upload, a sign-in is no longer valid.
  const signIns = calls.map(({ headers }) => headers.get("Authorization"));
  expect(signIns).toEqual(["Bearer sign-in", null]);
});

test("nothing is read from someone who may not upload", async () => {
  const { upload, answers, paths, files } = withPictures();
  expect(await upload(undefined, { Authorization: "" })).toEqual(refused(401, "signed_out"));
  expect(paths()).toEqual([]);
  expect(await upload(undefined, { Origin: "https://evil.example" })).toEqual(
    refused(403, "forbidden"),
  );
  for (const [status, code] of [
    [401, "signed_out"],
    [429, "too_many_pictures"],
    [409, "pictures_paused"],
  ] as const) {
    answers[servicePaths.beginPicture] = () => refusal(status, code);
    expect(await upload()).toEqual(refused(status, code));
  }
  expect(files.size).toBe(0);
});

test("only pictures are accepted, whatever the file claims to be", async () => {
  const text = new TextEncoder();
  const { upload, files } = withPictures();
  const impostors = [
    "",
    "hello",
    "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>",
    "GIF89a",
    "\0\0\0\x18ftypheic",
    "RIFF1234WAVE",
  ];
  for (const impostor of impostors) {
    expect(await upload(text.encode(impostor), { "Content-Type": "image/png" })).toEqual(
      refused(415, "not_a_picture"),
    );
  }
  // It starts like one, and the service finds out that it isn't.
  const disguised = withPictures({ format: "image/svg+xml" });
  expect(await disguised.upload()).toEqual(refused(415, "not_a_picture"));
  for (const code of [9412, 9516]) {
    const damaged = withPictures(undefined, code);
    expect(await damaged.upload()).toEqual(refused(415, "not_a_picture"));
    expect(damaged.files.size).toBe(0);
  }
  expect(files.size).toBe(0);
});

test("a file that is too large is not read to its end", async () => {
  const { upload, paths, files } = withPictures();
  const piece = new Uint8Array(1024 * 1024);
  let sent = 0;
  const endless = () =>
    new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent += piece.length;
        controller.enqueue(piece);
      },
    });
  expect(await upload(endless())).toEqual(refused(413, "too_big"));
  expect(sent).toBeLessThan(2 * MAX_PICTURE_BYTES);
  const honest = { "Content-Length": String(MAX_PICTURE_BYTES + 1) };
  expect(await upload(undefined, honest)).toEqual(refused(413, "too_big"));
  expect(paths()).not.toContain(servicePaths.finishPicture);

  const wide = withPictures({ format: "image/png", width: 20_000, height: 1_000 });
  expect(await wide.upload()).toEqual(refused(413, "too_big"));
  expect(wide.made).toEqual([]);
  expect(files.size + wide.files.size).toBe(0);
});

test("if the service fails, that is not the picture's fault, and we hear about it", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { upload, failures } = withPictures(undefined, 9422);
  expect(await upload()).toEqual(refused(503, "temporary"));
  expect(log).toHaveBeenCalledWith(expect.stringContaining("9422"));
  expect(failures()).toHaveLength(1);
});

test("a picture whose files were not kept is never called ready", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { env, upload, paths } = withPictures();
  env.PICTURES.put = async () => {
    throw new Error("Storage is down");
  };
  expect(await upload()).toEqual(refused(503, "temporary"));
  // The clean-up finds whatever is left of it, because Convex has known about it all along.
  expect(paths()).toEqual([servicePaths.beginPicture, servicePaths.failure]);
});

test("an upload that could not be finished is one that failed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { answers, upload, files } = withPictures();
  answers[servicePaths.finishPicture] = () => new Response("no", { status: 500 });
  expect(await upload()).toEqual(refused(503, "temporary"));
  expect(files.size).toBe(2);
});

test("a picture is shown only if Convex says so, every time", async () => {
  const { upload, send, request, answers, paths } = withPictures();
  await upload();
  const guest = "/api/guest/lists/some-public-id/pictures/picture/small";
  const shown = await request(guest);
  expect(shown.status).toBe(200);
  expect(Object.fromEntries(shown.headers)).toMatchObject({
    "content-type": "image/webp",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  expect((await shown.arrayBuffer()).byteLength).toBeGreaterThan(0);

  const own = "/api/pictures/picture/large";
  const signIn = { headers: { Authorization: "Bearer sign-in" } };
  expect((await send(own, signIn)).status).toBe(200);
  expect((await send(own)).status).toBe(401);

  const before = paths().length;
  // Nobody has opened a link in this browser.
  expect((await send(guest)).status).toBe(404);
  for (const size of ["huge", "constructor", "large%2F..%2Fsmall"]) {
    expect((await request(guest.replace("small", size))).status).toBe(404);
  }
  expect(paths()).toHaveLength(before);

  answers[servicePaths.guestPicture] = () => refusal(404, "unavailable");
  expect((await request(guest)).status).toBe(404);
  // Convex knows it, but the file is gone.
  answers[servicePaths.guestPicture] = () => Response.json({ key: "other" });
  const missing = await request(guest);
  expect(missing.status).toBe(404);
  expect(JSON.stringify(await missing.json())).not.toContain("other");
});

test("what we keep about a failure does not say which picture it was", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { request, answers, failures } = withPictures();
  answers[servicePaths.guestPicture] = () => new Response("no", { status: 500 });
  await request("/api/guest/lists/some-public-id/pictures/some-picture/small");
  expect(failures().map(({ body }) => body)).toEqual([
    { requestId: expect.any(String), route: "GET /api/guest/lists/…/pictures/…/small" },
  ]);
});

test("pictures have a limit of their own, because a page asks for many", async () => {
  const { env, request } = withPictures();
  const asked: string[] = [];
  const count = (name: string): Env["ADDRESS_LIMIT"] => ({
    limit: async () => {
      asked.push(name);
      return { success: true };
    },
  });
  Object.assign(env, { ADDRESS_LIMIT: count("address"), PICTURE_LIMIT: count("picture") });
  await request("/api/guest/lists/some-public-id/pictures/picture/small");
  await request("/healthz").catch(() => undefined);
  expect(asked).toEqual(["picture", "address"]);
});

test("the files go first, and only then does Convex forget them", async () => {
  const files = new Map(
    ["a", "b", "c", "other"].flatMap((key) =>
      ["large", "small"].map((size) => [`${key}/${size}`, COPY] as const),
    ),
  );
  const batches = [["a", "b"], ["c"], []];
  const log: string[] = [];
  const { tick, env } = startWorker({
    files,
    answer: ({ path, body }) => {
      if (path !== servicePaths.sweepPictures) return Response.json({ part: null });
      log.push(`forget ${(body as { gone: string[] }).gone.join(" ")}`);
      const pictures = batches.shift()!.map((key) => ({ id: `id-${key}`, key }));
      return Response.json({ pictures });
    },
  });
  const remove = env.PICTURES.delete;
  env.PICTURES.delete = async (names) => {
    log.push(`delete ${names.join(" ")}`);
    await remove(names);
  };
  await tick();
  expect(log).toEqual([
    "forget ",
    "delete a/large a/small b/large b/small",
    "forget id-a id-b",
    "delete c/large c/small",
    "forget id-c",
  ]);
  expect([...files.keys()]).toEqual(["other/large", "other/small"]);
});

test("if the files can't be deleted, Convex does not forget them", async () => {
  const { tick, env, calls } = startWorker({
    answer: () => Response.json({ pictures: [{ id: "id-a", key: "a" }] }),
  });
  env.PICTURES.delete = async () => {
    throw new Error("No");
  };
  await expect(tick()).rejects.toThrow();
  const asked = calls.filter(({ path }) => path === servicePaths.sweepPictures);
  expect(asked.map(({ body }) => body)).toEqual([{ gone: [] }]);
});

/** A Worker that is asked for a picture from these addresses, and shops that answer for it. */
function withShop(from: string[], pages: Record<string, () => Response>, problem?: number) {
  const { images } = imageService({ format: "image/png", width: 800, height: 600 }, problem);
  const asked: string[] = [];
  const answers: Record<string, () => Response> = {
    [servicePaths.takePicture]: () =>
      from.length > 0 ? Response.json({ key: KEY, from }) : refusal(404, "unavailable"),
    [servicePaths.finishPicture]: () => Response.json({ id: "picture", width: 960, height: 720 }),
  };
  const context = startWorker({
    images,
    answer: ({ path }) => answers[path]!(),
    shop: (url, init) => {
      expect(init.redirect).toBe("manual");
      expect(new Headers(init.headers).get("Accept")).toBe("image/jpeg, image/png, image/webp");
      asked.push(url);
      const page = pages[url];
      if (!page) throw new TypeError("Nobody is there");
      return page();
    },
  });
  const carry = (body: unknown = { pictureId: "picture" }) =>
    context.send("/service/pictures", { method: "POST", body: JSON.stringify(body) });
  return { ...context, asked, carry };
}
const picture = () => new Response(pngFile(80, 60));
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

test("Convex can have a picture fetched from a shop, and the first one that works is kept", async () => {
  const from = ["a", "b", "c", "d", "e"].map((name) => `https://toys.example/${name}.jpg`);
  const { carry, asked, files, calls } = withShop(from, {
    [from[1]!]: () => new Response(null, { status: 404 }),
    [from[2]!]: () => new Response("<svg></svg>"),
    [from[3]!]: () => redirect("//cdn.toys.example/d.jpg"),
    "https://cdn.toys.example/d.jpg": picture,
  });
  const response = await carry();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ id: "picture", width: 960, height: 720 });
  expect(asked).toEqual([...from.slice(0, 4), "https://cdn.toys.example/d.jpg"]);
  expect([...files.keys()]).toEqual([`${KEY}/large`, `${KEY}/small`]);
  expect(calls.map(({ path }) => path)).toEqual([
    servicePaths.takePicture,
    servicePaths.finishPicture,
  ]);
  expect(calls[1]!.body).toMatchObject({ pictureId: "picture", width: 960, height: 720 });
});

test("a shop can't lead us anywhere that only we could reach, or keep us busy", async () => {
  const from = ["a", "b", "c", "d"].map((name) => `https://toys.example/${name}.jpg`);
  const targets = ["http://toys.example/x", "https://169.254.169.254/x", "https://db.internal/x"];
  const long = { headers: { "Content-Length": String(MAX_PICTURE_BYTES + 1) } };
  const { carry, asked, files } = withShop(from, {
    ...Object.fromEntries(targets.map((target, i) => [from[i]!, () => redirect(target)])),
    [from[3]!]: () => new Response(pngFile(80, 60), long),
  });
  expect((await carry()).status).toBe(415);
  expect(asked).toEqual(from);

  const circle = withShop([from[0]!], { [from[0]!]: () => redirect("/a.jpg") });
  expect((await circle.carry()).status).toBe(415);
  expect(circle.asked).toHaveLength(4);
  expect(files.size + circle.files.size).toBe(0);
});

test("nobody but Convex can have anything fetched", async () => {
  const { carry, asked, calls } = withShop([], {});
  expect((await carry()).status).toBe(404);
  expect((await carry({ pictureId: "picture", from: ["https://toys.example/a"] })).status).toBe(400);
  expect((await carry("nonsense")).status).toBe(400);
  expect(asked).toEqual([]);
  expect(calls).toHaveLength(1);
});

test("once the image service is used up, no more pictures are tried", async () => {
  const from = ["https://toys.example/a.jpg", "https://toys.example/b.jpg"];
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { carry, asked } = withShop(from, { [from[0]!]: picture, [from[1]!]: picture }, 9422);
  expect((await carry()).status).toBe(503);
  expect(asked).toHaveLength(1);
  log.mockRestore();
});
