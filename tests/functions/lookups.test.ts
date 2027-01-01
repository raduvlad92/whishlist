import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import { editable, plain, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const SECOND = 1_000;
const HOUR = DAY / 24;
const NOW = Date.parse("2026-12-26T12:00:00Z");
beforeEach(() => vi.setSystemTime(NOW));

const socks = (id: number) => `https://www.tchibo.de/products/${id}/warme-socken`;
const lamb = (id: number) => `https://www.ikea.com/de/de/p/lamm-weiss-${10_000_000 + id}/`;
const book = (id: number) =>
  `https://www.hugendubel.de/de/buch_gebunden/ein_buch-${id}-produkt-details.html`;

const euros = (amountMinor: number) => ({ amountMinor, currency: "EUR" as const });
const pageWith = (more: object, ...prices: string[]) => {
  const offers = prices.map((price) => ({ "@type": "Offer", price, priceCurrency: "EUR" }));
  const product = { "@type": "Product", offers, ...more };
  return `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
};
const pageOf = (name: string, ...prices: string[]) => pageWith({ name }, ...prices);
const show = (name: string, ...prices: string[]) => new Response(pageOf(name, ...prices));
const status = (code: number) => new Response(null, { status: code });
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

type Answer = Response | Promise<Response>;
type Shop = { answer: (url: string) => Answer; robots: (url: string) => Answer };

/** Where the Worker is, which fetches pictures. Nobody is there unless a test says so. */
const APP = "https://wishlist.example";

/** Leo's organiser, and shops that answer whatever a test wants. */
async function withShops() {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PAUSED", "");
  const asked: string[] = [];
  const shop: Shop = {
    answer: () => show("Warm socks", "12.99"),
    robots: () => status(404),
  };
  /** Which pictures the Worker was told to fetch. It gets all of them, unless a test says so. */
  const fetched: string[][] = [];
  const worker = { works: true };
  const context = await withOwners();
  const { t, owner, listId } = context;
  const carryPicture = async (init: RequestInit) => {
    const { pictureId } = JSON.parse(String(init.body)) as { pictureId: string };
    const wanted = await t.mutation(internal.jobs.shopPictures.take, { pictureId });
    fetched.push(wanted!.from);
    // Nobody else can have it fetched as well.
    expect(await t.mutation(internal.jobs.shopPictures.take, { pictureId })).toBeNull();
    if (!worker.works) return status(415);
    const size = { width: 600, height: 400, bytes: 9_000 };
    return Response.json(
      await t.mutation(internal.owner.pictures.finish, { pictureId, ...size }),
    );
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === `${APP}/service/pictures`) return carryPicture(init);
    expect(init.redirect).toBe("manual");
    expect(new Headers(init.headers).has("Cookie")).toBe(false);
    if (url.endsWith("/robots.txt")) return shop.robots(url);
    asked.push(url);
    return shop.answer(url);
  });

  const { imports } = api.owner;
  const paste = (...lines: string[]) =>
    owner.mutation(imports.start, {
      listId,
      draftKey: crypto.randomUUID(),
      text: lines.join("\n"),
    });
  const read = async (batchId: string) => (await owner.query(imports.get, { batchId }))!;
  const rows = async (batchId: string) => (await read(batchId)).rows;
  /** Lets time pass, with everything that was planned for it, but without waiting for shops. */
  const pass = async (time = 0) => {
    vi.advanceTimersByTime(time);
    for (let round = 0; round < 40; round++) {
      vi.advanceTimersByTime(1);
      for (let turn = 0; turn < 40; turn++) await Promise.resolve();
    }
  };
  const wait = async (time = 0) => {
    await pass(time);
    await t.finishInProgressScheduledFunctions();
    await pass();
  };
  const lookups = () => t.run((ctx) => ctx.db.query("lookups").collect());
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  const given = { ...context, imports, shop, asked, fetched, worker };
  return { ...given, paste, read, rows, pass, wait, lookups, attention };
}

test("the shop's page fills in what is missing, once for every row with the link", async () => {
  const { paste, rows, read, wait, asked, lookups } = await withShops();
  const batchId = await paste(
    socks(1),
    `Socks for Leo ${socks(1)}?cs=22`,
    `A lamb ${lamb(1)}`,
    "https://www.ebay.de/toy-train-set",
  );
  expect((await rows(batchId)).map(({ status, title }) => [status, title])).toEqual([
    ["fetching", "Warme socken"],
    ["fetching", "Socks for Leo"],
    ["fetching", "A lamb"],
    ["ready", "Toy train set"],
  ]);
  expect((await read(batchId)).looksAtShops).toBe(true);

  await wait();
  expect(asked.toSorted()).toEqual([lamb(1), socks(1)]);
  const found = { price: euros(1299), seenAt: expect.any(Number), shopProblem: null };
  const [first, second, third, other] = await rows(batchId);
  expect(first).toMatchObject({ status: "ready", title: "Warm socks", ...found });
  expect(second).toMatchObject({ status: "ready", title: "Socks for Leo", ...found });
  expect(third).toMatchObject({ status: "ready", title: "A lamb", ...found });
  expect(other).toMatchObject({ price: null, seenAt: null, shopProblem: null });
  expect(new Date(first!.seenAt!).toISOString()).toMatch(/^2026-12-26/);
  expect((await lookups()).map(({ state }) => state)).toEqual(["read", "read"]);
});

test("what is added to the list says when its shop showed the price", async () => {
  const { owner, listId, paste, rows, wait, imports, list } = await withShops();
  const batchId = await paste(`A lamb ${lamb(1)}`, `Lamb ${socks(1)}`, `Socks ${socks(2)}`);
  await wait();
  const [lambRow, sameLamb, other] = await rows(batchId);
  await owner.mutation(imports.edit, {
    rowId: other!.id,
    row: { title: "Socks", url: socks(2), price: euros(999) },
  });
  await owner.mutation(imports.add, { batchId, rowIds: [lambRow!.id] });
  const added = async () => (await list()).wishes.at(-1)!;
  const seenAt = lambRow!.seenAt!;
  expect(await added()).toMatchObject({
    title: "A lamb",
    options: [{ price: euros(1299), offers: [{ url: lamb(1), price: null, seenAt }] }],
  });

  const { id: wishId, options } = await added();
  const join = (rowId: string, optionId: string | null) =>
    owner.mutation(imports.join, { rowId, wishId, optionId });
  await join(sameLamb!.id, options[0]!.id);
  await join(other!.id, null);
  const [first, second] = (await added()).options;
  expect(first!.offers).toMatchObject([
    { url: lamb(1), seenAt },
    { url: socks(1), price: null, seenAt: sameLamb!.seenAt },
  ]);
  // The organiser entered this one.
  expect(second).toMatchObject({ price: euros(999), offers: [{ url: socks(2) }] });
  expect(second!.offers[0]).not.toHaveProperty("seenAt");
  expect((await owner.query(api.owner.lists.get, { listId }))!.wishes).toHaveLength(2);
});

test("nobody is asked whose shop was switched off, or while all of them are", async () => {
  const { paste, rows, read, wait, asked, lookups } = await withShops();
  vi.stubEnv("SHOPS_OFF", "thalia.de, Tchibo.de");
  const batchId = await paste(socks(1), "https://shop.tchibo.de/warme-socken");
  await wait();
  expect((await rows(batchId))[0]).toMatchObject({ status: "ready", title: "Warme socken" });
  expect((await rows(batchId))[1]).toMatchObject({ status: "duplicate" });

  for (const [name, value] of [
    ["SHOPS_OFF", "ikea.com"],
    ["PAUSED", "everything"],
    ["PAUSED", "shops"],
  ] as const) {
    const late = await paste(lamb(1));
    vi.stubEnv(name, value);
    await wait();
    if (value === "shops") expect((await read(late)).looksAtShops).toBe(false);
    vi.stubEnv("PAUSED", "");
    expect((await rows(late))[0]).toMatchObject({ status: "ready", shopProblem: null });
    vi.stubEnv("SHOPS_OFF", "");
  }
  expect(asked).toEqual([]);
  expect((await lookups()).map(({ state }) => state)).toEqual(["dropped", "dropped", "dropped"]);
});

test("a shop says in its robots.txt what we may read", async () => {
  const { paste, rows, wait, shop, asked, lookups } = await withShops();
  const answers: Record<string, () => Response> = {
    "https://a.example/robots.txt": () => new Response("User-agent: *\nDisallow: /secret"),
    "https://b.example/robots.txt": () => status(403),
    "https://c.example/robots.txt": () => status(500),
    "https://d.example/robots.txt": () => redirect("https://www.d.example/robots.txt"),
    "https://www.d.example/robots.txt": () => new Response("User-agent: *\nDisallow: /"),
  };
  shop.robots = (url) => answers[url]?.() ?? status(404);
  const links = ["a.example/secret/1", "a.example/2", "b.example/3", "c.example/4", "d.example/5"];
  const batchId = await paste(...links.map((link) => `https://${link}`));
  for (const time of [0, 5, 20]) await wait(time * SECOND);
  expect(asked).toEqual(["https://a.example/2"]);
  expect((await rows(batchId)).map(({ shopProblem }) => shopProblem)).toEqual([
    "unreadable",
    null,
    "unreadable",
    "unreadable",
    "unreadable",
  ]);
  expect((await lookups()).map(({ problem }) => problem)).toEqual([
    "not_allowed",
    null,
    "http_403",
    "http_500",
    "not_allowed",
  ]);
});

test("a picture and a description come along, and go to the idea", async () => {
  const { t, owner, listId, imports, paste, rows, wait, shop, fetched, list, worker } =
    await withShops();
  vi.stubEnv("APP_URL", APP);
  const more = (id: number) => ({
    name: `Socks ${id}`,
    description: "They are warm.",
    image: [1, 2, 3, 4].map((place) => `https://cdn.example/${id}-${place}.jpg`),
  });
  shop.answer = (url) => new Response(pageWith(more(Number(/\d+/.exec(url)![0])), "12.99"));
  const pictures = () => t.run((ctx) => ctx.db.query("pictures").collect());
  const batchId = await paste(socks(1), `Again ${socks(1)}?x=1`, socks(2));
  await wait();
  expect(fetched.toSorted()).toEqual(
    [1, 2].map((id) => [1, 2, 3].map((place) => `https://cdn.example/${id}-${place}.jpg`)),
  );
  const [first, same, second] = await rows(batchId);
  const picture = { id: expect.any(String), width: 600, height: 400 };
  expect(first).toMatchObject({ title: "Socks 1", note: "They are warm.", picture });
  expect(same).toMatchObject({ title: "Again", picture: first!.picture });
  expect((await pictures()).map(({ state }) => state)).toEqual(["used", "used"]);

  await owner.mutation(imports.add, { batchId, rowIds: [first!.id] });
  const added = async () => (await list()).wishes.at(-1)!;
  expect(await added()).toMatchObject({ note: "They are warm.", picture: first!.picture });
  // The other row still has the picture of this one.
  const { id: wishId, revision } = await added();
  await owner.mutation(api.owner.wishes.withdraw, { wishId, revision });
  expect((await pictures()).map(({ state }) => state)).toEqual(["used", "used"]);

  // Another link leads to something else.
  const row = { title: second!.title, price: second!.price, note: second!.note };
  worker.works = false;
  const change = { ...row, note: "", url: socks(3) };
  await owner.mutation(imports.edit, { rowId: second!.id, row: change });
  expect((await rows(batchId))[2]).toMatchObject({ status: "fetching", picture: null, note: null });
  await wait();
  expect((await rows(batchId))[2]).toMatchObject({
    title: "Socks 2",
    note: "They are warm.",
    picture: null,
    shopProblem: null,
  });
  expect((await pictures()).map(({ state }) => state)).toEqual(["used", "removed", "uploading"]);
  // What the organiser wrote or took out stays.
  const again = { rowId: second!.id, row: { ...change, title: "Mine" } };
  await owner.mutation(imports.edit, again);
  expect((await rows(batchId))[2]).toMatchObject({ title: "Mine", note: null });

  // Nothing shows it once the pasted links are gone.
  await owner.mutation(api.owner.lists.close, { listId, archive: false });
  vi.setSystemTime(Date.now() + 7 * DAY);
  await t.mutation(internal.jobs.retention.start, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect((await pictures()).map(({ state }) => state)).toEqual(["removed", "removed", "uploading"]);
});

test("a shop gets two requests at a time, and a batch makes four", async () => {
  const { paste, rows, pass, wait, shop, asked } = await withShops();
  const open = new Map<string, () => void>();
  shop.answer = (url) =>
    new Promise((resolve) => open.set(url, () => resolve(show("Something", "5.00"))));
  const answer = async (url: string) => {
    open.get(url)!();
    open.delete(url);
    await pass();
  };
  const links = [1, 2, 3].flatMap((id) => [socks(id), lamb(id), book(id)]);
  const batchId = await paste(...links);
  await pass();
  expect([...open.keys()]).toEqual([socks(1), lamb(1), book(1), socks(2)]);
  // Another batch has room of its own, but the shops have not.
  const other = await paste(socks(4), lamb(4), lamb(5));
  await pass();
  expect([...open.keys()].slice(4)).toEqual([lamb(4)]);

  await answer(book(1));
  expect([...open.keys()].slice(4)).toEqual([book(2)]);
  await answer(socks(1));
  expect([...open.keys()].slice(4)).toEqual([socks(3)]);
  while (open.size > 0) await answer([...open.keys()][0]!);
  await wait();
  expect(asked).toHaveLength(12);
  const all = [...(await rows(batchId)), ...(await rows(other))];
  expect(all.map(({ price }) => price)).toEqual(all.map(() => euros(500)));
});

test("a shop in trouble gets two more chances, and then the organiser one more", async () => {
  const { owner, imports, paste, rows, wait, shop, asked } = await withShops();
  const answers = [status(503), status(500), show("Warm socks", "12.99")];
  shop.answer = () => answers.shift() ?? Promise.reject(new Error("No connection"));
  const batchId = await paste(socks(1));
  await wait();
  expect(asked).toHaveLength(1);
  await wait(4 * SECOND);
  expect(asked).toHaveLength(1);
  expect((await rows(batchId))[0]!.status).toBe("fetching");
  await wait(1 * SECOND);
  expect(asked).toHaveLength(2);
  await wait(20 * SECOND);
  expect((await rows(batchId))[0]).toMatchObject({ status: "ready", price: euros(1299) });

  const second = await paste(socks(2));
  for (const time of [0, 5, 20, 60, 600]) await wait(time * SECOND);
  expect(asked).toHaveLength(3 + 3);
  const [row] = await rows(second);
  expect(row).toMatchObject({ status: "ready", title: "Warme socken", shopProblem: "unreadable" });

  answers.push(show("Thick socks", "9.99"));
  await owner.mutation(imports.lookAgain, { rowId: row!.id });
  expect((await rows(second))[0]).toMatchObject({ status: "fetching", shopProblem: null });
  await wait();
  expect((await rows(second))[0]).toMatchObject({ title: "Thick socks", price: euros(999) });
  // Nothing is left to ask about.
  await owner.mutation(imports.lookAgain, { rowId: row!.id });
  await wait();
  expect(asked).toHaveLength(7);
});

test("an attempt that never comes back is replaced, and its answer comes too late", async () => {
  const { paste, rows, pass, shop, asked } = await withShops();
  const open: ((answer: Response) => void)[] = [];
  shop.answer = () => new Promise((resolve) => open.push(resolve));
  const batchId = await paste(socks(1));
  await pass();
  await pass(30 * SECOND);
  await pass(5 * SECOND);
  expect(asked).toHaveLength(2);
  open[0]!(show("Late socks", "1.00"));
  await pass();
  expect((await rows(batchId))[0]!.status).toBe("fetching");
  open[1]!(show("Warm socks", "12.99"));
  await pass();
  expect((await rows(batchId))[0]).toMatchObject({ title: "Warm socks", price: euros(1299) });
});

test("a shop that turns us away is left alone for an hour", async () => {
  const { paste, rows, wait, shop, asked } = await withShops();
  shop.answer = (url) => (url.includes("tchibo") ? status(429) : show("Something", "5.00"));
  const batchId = await paste(...[1, 2, 3, 4].map(socks), lamb(1));
  await wait();
  // The first two were on their way together.
  expect(asked.filter((url) => url.includes("tchibo"))).toHaveLength(2);
  expect((await rows(batchId)).map(({ shopProblem }) => shopProblem)).toEqual([
    ...[1, 2, 3, 4].map(() => "unreadable"),
    null,
  ]);
  shop.answer = () => show("Warm socks", "12.99");
  await wait(HOUR / 2);
  const soon = await paste(socks(5));
  await wait();
  expect((await rows(soon))[0]!.shopProblem).toBe("unreadable");
  await wait(HOUR / 2);
  const later = await paste(socks(6));
  await wait();
  expect((await rows(later))[0]).toMatchObject({ title: "Warm socks", shopProblem: null });
});

test("a redirect is only followed to a page that we would look at as well", async () => {
  const { t, paste, rows, wait, shop, asked } = await withShops();
  const targets: Record<string, string> = {
    [socks(1)]: "/products/2/warme-socken?utm_source=x",
    [socks(3)]: "https://www.tchibo.de/",
    [socks(4)]: "https://www.ebay.de/socken",
    [socks(5)]: lamb(1),
    [socks(6)]: "http://www.tchibo.de/products/7/warme-socken",
    [socks(8)]: socks(8),
    [socks(9)]: "https://127.0.0.1/products/9/x",
  };
  shop.answer = (url) => (targets[url] ? redirect(targets[url]) : show("Warm socks", "12.99"));
  const batchId = await paste(...[1, 3, 4, 5, 6, 8, 9].map(socks));
  await wait();
  expect((await rows(batchId)).map(({ shopProblem }) => shopProblem)).toEqual([
    null,
    "unreadable",
    "unreadable",
    null,
    ...[6, 8, 9].map(() => "unreadable"),
  ]);
  const others = asked.filter((url) => url !== socks(8));
  expect(others.toSorted()).toEqual([lamb(1), ...[1, 2, 3, 4, 5, 6, 9].map(socks)]);
  expect(asked).toHaveLength(others.length + 4);

  const check = (link: string) => t.action(internal.jobs.lookups.check, { link });
  expect(await check(socks(1))).toMatchObject({ product: { title: "Warm socks" }, problem: null });
  expect(await check(socks(4))).toMatchObject({ product: null, problem: "elsewhere" });
  expect(await check("https://example.com/")).toBeNull();
});

test("what is unclear is left to the organiser", async () => {
  const { paste, rows, wait, shop, lookups } = await withShops();
  const encoder = new TextEncoder();
  /** A page that arrives in pieces of a megabyte, like a real one arrives in smaller ones. */
  const long = (megabytes: number) => {
    const pieces = Array.from({ length: megabytes }, () => "<p>So</p>\n".repeat(105_000));
    const parts = [...pieces, pageOf("Warm socks", "12.99")].map((part) => encoder.encode(part));
    const pull = (stream: ReadableStreamDefaultController) => {
      const part = parts.shift();
      if (part) stream.enqueue(part);
      else stream.close();
    };
    return new Response(new ReadableStream({ pull }));
  };
  const answers: Record<string, () => Response> = {
    [socks(1)]: () => show("Warm socks", "9.99", "12.99"),
    [socks(2)]: () => show("Warm socks"),
    [socks(3)]: () => status(404),
    [socks(4)]: () => new Response("<h1>Are you a robot?</h1>"),
    // More than we read.
    [socks(5)]: () => long(3),
    [socks(6)]: () => long(2),
  };
  shop.answer = (url) => answers[url]!();
  const batchId = await paste(...[1, 2, 3, 4, 5, 6].map(socks));
  await wait();
  expect((await rows(batchId)).map((row) => [row.title, row.price, row.shopProblem])).toEqual([
    ["Warm socks", euros(999), "several_prices"],
    ["Warm socks", null, "no_price"],
    ["Warme socken", null, "unreadable"],
    ["Warme socken", null, "unreadable"],
    ["Warme socken", null, "unreadable"],
    ["Warm socks", euros(1299), null],
  ]);
  expect((await lookups()).map(({ problem }) => problem)).toEqual([
    null,
    null,
    "http_404",
    "unclear",
    "unclear",
    null,
  ]);
});

test("whatever the organiser decided in the meantime stays", async () => {
  const { owner, imports, paste, rows, pass, shop, asked, lookups } = await withShops();
  const open = new Map<string, () => void>();
  shop.answer = (url) =>
    new Promise((resolve) => open.set(url, () => resolve(show("From the shop", "12.99"))));
  const answer = async () => {
    for (const resolve of open.values()) resolve();
    open.clear();
    await pass();
  };
  const batchId = await paste(socks(1), socks(2), `Three ${socks(3)}`, lamb(1), lamb(2), lamb(3));
  await pass();
  const [edited, moved, skipped] = await rows(batchId);
  const mine = { title: "My own words", price: null };
  await owner.mutation(imports.edit, { rowId: edited!.id, row: { ...mine, url: edited!.url } });
  await owner.mutation(imports.edit, { rowId: moved!.id, row: { ...mine, url: lamb(9) } });
  await owner.mutation(imports.skip, { rowId: skipped!.id, skipped: true });
  expect((await rows(batchId)).map(({ status }) => status)).toEqual([
    "ready",
    "fetching",
    "skipped",
    "fetching",
    "fetching",
    "fetching",
  ]);
  for (let round = 0; round < 3; round++) await answer();
  const [first, second, third] = await rows(batchId);
  expect(first).toMatchObject({ title: "My own words", price: null, seenAt: null });
  // Another link was a new question, but its name was already given.
  expect(second).toMatchObject({ title: "My own words", price: euros(1299) });
  expect(third).toMatchObject({ status: "skipped", price: null });
  // It was skipped before its turn came.
  expect(asked).not.toContain(socks(3));
  await owner.mutation(imports.skip, { rowId: third!.id, skipped: false });
  expect((await rows(batchId))[2]).toMatchObject({ status: "ready", title: "Three" });
  expect((await lookups()).filter(({ state }) => state === "dropped")).toHaveLength(1);

  // A price that the organiser changed is no longer what the shop said.
  const row = { title: second!.title, url: second!.url, price: second!.price };
  await owner.mutation(imports.edit, { rowId: second!.id, row: { ...row, title: "A lamb" } });
  expect((await rows(batchId))[1]!.seenAt).not.toBeNull();
  await owner.mutation(imports.edit, { rowId: second!.id, row: { ...row, price: euros(500) } });
  expect((await rows(batchId))[1]).toMatchObject({ price: euros(500), seenAt: null });
});

test("nobody is asked about a list that was closed or an account that was deleted", async () => {
  const { t, paste, pass, wait, shop, asked, lookups, owner, listId } = await withShops();
  const open: (() => void)[] = [];
  shop.answer = () => new Promise((resolve) => open.push(() => resolve(show("Socks", "1.00"))));
  await paste(...[1, 2, 3].map(socks));
  await pass();
  await owner.mutation(api.owner.lists.close, { listId, archive: false });
  open[0]!();
  await pass();
  expect(asked).toHaveLength(2);
  expect((await lookups()).map(({ state }) => state)).toEqual(["read", "running", "dropped"]);

  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "owner" });
  await pass();
  expect(await lookups()).toEqual([]);
  open[1]!();
  await wait();
  expect(await lookups()).toEqual([]);
});

test("one organiser can have a limited number of pages looked at in a day", async () => {
  const { owner, imports, paste, rows, wait, asked } = await withShops();
  const pages = Array.from({ length: LIMITS.lookupsPerDay + 2 }, (_, i) => socks(i + 1));
  const batches: string[] = [];
  for (let i = 0; i < pages.length; i += 30) {
    batches.push(await paste(...pages.slice(i, i + 30)));
    for (let round = 0; round < 5; round++) await wait();
  }
  expect(asked).toHaveLength(LIMITS.lookupsPerDay);
  const last = await rows(batches.at(-1)!);
  expect(last.slice(-3).map(({ shopProblem }) => shopProblem)).toEqual([null, "limit", "limit"]);
  expect(last.at(-1)).toMatchObject({ title: "Warme socken", price: null });
  await owner.mutation(imports.lookAgain, { rowId: last.at(-1)!.id });
  expect((await rows(batches.at(-1)!)).at(-1)!.shopProblem).toBe("limit");

  await wait(DAY);
  await owner.mutation(imports.lookAgain, { rowId: last.at(-1)!.id });
  await wait();
  expect((await rows(batches.at(-1)!)).at(-1)).toMatchObject({ price: euros(1299) });
});

test("somebody is told once a shop can't be read any more", async () => {
  const { paste, wait, shop, attention, owner } = await withShops();
  await paste(socks(1));
  await wait();
  await wait(DAY / 2);
  shop.answer = () => new Response("<h1>Everything is new!</h1>");
  await paste(...[2, 3, 4].map(socks), ...[1, 2].map(lamb));
  await wait();
  // Another one worked today.
  expect(await attention()).toEqual([]);
  vi.setSystemTime(Date.now() + DAY / 2 + HOUR);
  expect(await attention()).toEqual(["shops_failing"]);
  // What somebody brought along says nothing about that.
  const open = { text: pageOf("Lamb", "5.00"), loaded: lamb(9) };
  expect(await owner.action(api.owner.shopPages.look, { link: lamb(9), open })).toMatchObject({
    problem: null,
  });
  expect(await attention()).toEqual(["shops_failing"]);
  // Whoever switched them off knows that.
  vi.stubEnv("PAUSED", "shops");
  expect(await attention()).toEqual([]);
});

/** The form of one idea, which waits for the answer itself. */
async function withForm() {
  const context = await withShops();
  const { shopPages } = api.owner;
  const { owner, shop } = context;
  vi.stubEnv("APP_URL", APP);
  const image = [1, 2, 3, 4].map((place) => `https://cdn.example/${place}.jpg`);
  const page = { name: "Train", description: "It is red.", image };
  shop.answer = () => new Response(pageWith(page, "12.99", "15.99"));
  const look = (link: string, text?: string) =>
    owner.action(shopPages.look, { link, ...(text && { open: { text, loaded: link } }) });
  const another = (link: string, place: number) =>
    owner.action(shopPages.picture, { link, place });
  return { ...context, look, another };
}
const train = "https://toys.example/train";

test("the form of an idea gets everything from a link at once", async () => {
  const { look, another, fetched, lookups, t, stranger } = await withForm();
  expect(await look(`${train}?utm_source=x#top`)).toEqual({
    problem: null,
    product: {
      title: "Train",
      about: "It is red.",
      price: euros(1299),
      hasSeveralPrices: true,
    },
    picture: { id: expect.any(String), width: 600, height: 400 },
    more: 4,
    isOutdated: false,
  });
  expect(await lookups()).toMatchObject([{ state: "read", address: train, attempts: 1 }]);
  expect((await lookups())[0]).not.toHaveProperty("batchId");

  expect(await another(train, 3)).toMatchObject({ width: 600 });
  expect(fetched.at(-1)).toEqual(["https://cdn.example/4.jpg"]);
  expect(await another(train, 4)).toBeNull();
  // Only whoever had it looked at.
  const { shopPages } = api.owner;
  expect(await stranger.action(shopPages.picture, { link: train, place: 0 })).toBeNull();
  await expect(t.action(shopPages.look, { link: train })).rejects.toThrow("Not signed in");
  expect(fetched).toHaveLength(2);
});

test("the form hears why there is nothing to fill in, and nothing is tried twice", async () => {
  const { look, shop, asked, lookups, wait } = await withForm();
  expect(await look("https://www.ebay.de/train")).toEqual({ problem: "unknown" });
  expect(await look("nonsense")).toEqual({ problem: "unknown" });
  shop.answer = () => status(503);
  expect(await look(train)).toEqual({ problem: "unreadable" });
  await wait(DAY / 2);
  expect(asked).toHaveLength(1);
  shop.answer = () => status(429);
  expect(await look(train)).toEqual({ problem: "unreadable" });
  // For an hour, nobody even asks.
  expect(await look("https://toys.example/kite")).toEqual({ problem: "unreadable" });
  expect(asked).toHaveLength(2);
  expect((await lookups()).map(({ state, problem }) => [state, problem])).toEqual([
    ["failed", "http_503"],
    ["failed", "http_429"],
  ]);
  vi.stubEnv("PAUSED", "shops");
  expect(await look("https://other.example/kite")).toEqual({ problem: "unknown" });
});

test("a page that an organiser had open is read without asking the shop", async () => {
  const context = await withForm();
  const { look, another, shop, asked, fetched, lookups, owner, listId, list, t } = context;
  const image = ["https://cdn.example/1.jpg", "https://cdn.example/2.jpg"];
  const text = pageWith({ name: "Kite", image }, "9.99");
  const kite = "https://closed.example/kite";
  shop.answer = () => status(403);
  expect(await look(kite)).toEqual({ problem: "unreadable" });
  expect(asked).toHaveLength(1);
  // The shop turned us away, but not them.
  expect(await look(kite, text)).toMatchObject({
    problem: null,
    product: { title: "Kite", price: euros(999) },
    picture: { width: 600 },
    more: 2,
    isOutdated: false,
  });
  expect(await another(kite, 1)).toMatchObject({ width: 600 });
  expect(fetched.at(-1)).toEqual(["https://cdn.example/2.jpg"]);
  expect(asked).toHaveLength(1);

  // Anyone could claim such a price, so it never counts as seen in the shop.
  expect((await lookups()).at(-1)).toMatchObject({ wasOpen: true, found: { price: null } });
  const offers = [{ id: null, url: kite, price: null }];
  const wish = { ...simpleWish("Kite"), options: [{ ...plain, price: euros(999), offers }] };
  await owner.mutation(api.owner.wishes.add, { listId, wish });
  expect((await list()).wishes.at(-1)!.options[0]!.offers[0]!.seenAt ?? null).toBeNull();

  // What says nothing is no better than the link alone.
  shop.answer = () => show("Ball", "5.00");
  const ball = await look("https://toys.example/ball", "<p>Hello</p>");
  expect(ball).toMatchObject({ product: { title: "Ball" } });
  expect(asked).toHaveLength(2);
  expect(await look("https://www.ebay.de/itm/1", text)).toEqual({ problem: "unknown" });
  vi.stubEnv("SHOPS_OFF", "closed.example");
  expect(await look(kite, text)).toEqual({ problem: "unknown" });
  const open = { text, loaded: kite };
  const anyone = t.action(api.owner.shopPages.look, { link: kite, open });
  await expect(anyone).rejects.toThrow("Not signed in");
});

test("a form counts towards what one organiser can have looked at in a day", async () => {
  const { look, t, asked } = await withForm();
  const { accountId } = (await t.run((ctx) => ctx.db.query("lists").first()))!;
  await t.run(async (ctx) => {
    for (let i = 0; i < LIMITS.lookupsPerDay; i++) {
      const page = { shop: "toys.example", address: `${train}/${i}` };
      const rest = { state: "read" as const, attempts: 1, dueAt: 0, problem: null };
      await ctx.db.insert("lookups", { accountId, ...page, ...rest });
    }
  });
  expect(await look(train)).toEqual({ problem: "limit" });
  expect(asked).toEqual([]);
});

test("an idea says when its shop showed the price, if that is the one it still has", async () => {
  const { look, owner, listId, list, wait, t, lookups } = await withForm();
  await look(train);
  const { at } = (await lookups())[0]!.found!;
  await wait(HOUR);
  const offer = (url: string, price: ReturnType<typeof euros> | null = null) => ({
    id: null,
    url,
    price,
  });
  const add = async (price: ReturnType<typeof euros> | null, ...offers: object[]) => {
    const option = { ...plain, price, offers } as typeof plain;
    const wish = { ...simpleWish("Train"), options: [option] };
    await owner.mutation(api.owner.wishes.add, { listId, wish });
    return (await list()).wishes.at(-1)!;
  };
  const seen = ({ options }: Awaited<ReturnType<typeof add>>) =>
    options[0]!.offers.map(({ seenAt }) => seenAt ?? null);
  const first = await add(euros(1299), offer(`${train}?utm_source=x`), offer(`${train}/2`));
  expect(seen(first)).toEqual([at, null]);
  expect(seen(await add(euros(1500), offer(train, euros(1299))))).toEqual([at]);
  expect(seen(await add(euros(1500), offer(train)))).toEqual([null]);
  expect(seen(await add(null, offer(train)))).toEqual([null]);

  // Looking again makes the date a new one.
  await look(train);
  const { id: wishId, revision } = first;
  await owner.mutation(api.owner.wishes.update, { wishId, revision, wish: editable(first) });
  const now = (await list()).wishes.find(({ id }) => id === wishId)!;
  expect(seen(now)).toEqual([expect.any(Number), null]);
  expect(seen(now)[0]).toBeGreaterThan(at);

  // None of it is kept for long.
  vi.setSystemTime(Date.now() + 7 * DAY);
  await t.mutation(internal.jobs.retention.start, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("lookups").collect())).toEqual([]);
});

test("nothing that a form asked for survives its account", async () => {
  const { look, t, lookups } = await withForm();
  await look(train);
  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "owner" });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await lookups()).toEqual([]);
  const pictures = await t.run((ctx) => ctx.db.query("pictures").collect());
  expect(pictures.map(({ state }) => state)).toEqual(["removed"]);
});
