import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { LIMITS } from "../../shared/wishes.ts";
import { withOwners } from "./owners.ts";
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
const pageOf = (name: string, ...prices: string[]) => {
  const offers = prices.map((price) => ({ "@type": "Offer", price, priceCurrency: "EUR" }));
  const product = { "@type": "Product", name, offers };
  return `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
};
const show = (name: string, ...prices: string[]) => new Response(pageOf(name, ...prices));
const status = (code: number) => new Response(null, { status: code });
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

type Answer = Response | Promise<Response>;

/** Leo's organiser, and shops that answer whatever a test wants. */
async function withShops(shops = "tchibo ikea_de hugendubel") {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("SHOPS", shops);
  const asked: string[] = [];
  const shop: { answer: (url: string) => Answer } = { answer: () => show("Warm socks", "12.99") };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe("manual");
    expect(new Headers(init.headers).has("Cookie")).toBe(false);
    asked.push(url);
    return shop.answer(url);
  });

  const context = await withOwners();
  const { t, owner, listId } = context;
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
  return { ...context, imports, shop, asked, paste, read, rows, pass, wait, lookups, attention };
}

test("the shop's page fills in what is missing, once for every row with the link", async () => {
  const { paste, rows, read, wait, asked, lookups } = await withShops();
  const batchId = await paste(
    socks(1),
    `Socks for Leo ${socks(1)}?cs=22`,
    `A lamb ${lamb(1)}`,
    "https://example.com/toy-train-set",
  );
  expect((await rows(batchId)).map(({ status, title }) => [status, title])).toEqual([
    ["fetching", "Warme socken"],
    ["fetching", "Socks for Leo"],
    ["fetching", "A lamb"],
    ["ready", "Toy train set"],
  ]);
  expect((await read(batchId)).shops).toEqual(["hugendubel.de", "ikea.com/de", "tchibo.de"]);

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

test("nobody is asked unless their shop is switched on", async () => {
  const { paste, rows, read, wait, asked, lookups } = await withShops("ikea_de, thalia");
  const batchId = await paste(socks(1));
  await wait();
  expect((await rows(batchId))[0]).toMatchObject({ status: "ready", title: "Warme socken" });
  expect((await read(batchId)).shops).toEqual(["ikea.com/de"]);

  for (const [name, value] of [
    ["SHOPS", ""],
    ["PAUSED", "everything"],
  ] as const) {
    const late = await paste(lamb(1));
    vi.stubEnv(name, value);
    await wait();
    vi.stubEnv("PAUSED", "");
    expect((await rows(late))[0]).toMatchObject({ status: "ready", shopProblem: null });
    vi.stubEnv("SHOPS", "ikea_de");
  }
  expect(asked).toEqual([]);
  expect((await lookups()).map(({ state }) => state)).toEqual(["dropped", "dropped"]);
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

test("a redirect is only followed to another product page of the same shop", async () => {
  const { t, paste, rows, wait, shop, asked } = await withShops();
  const targets: Record<string, string> = {
    [socks(1)]: "/products/2/warme-socken?utm_source=x",
    [socks(3)]: "https://www.tchibo.de/categories/socken",
    [socks(4)]: "https://evil.example/products/4/warme-socken",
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
    ...[3, 4, 5, 6, 8, 9].map(() => "unreadable"),
  ]);
  const others = asked.filter((url) => url !== socks(8));
  expect(others.toSorted()).toEqual([1, 2, 3, 4, 5, 6, 9].map(socks));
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
    ["Warm socks", null, "several_prices"],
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
  const { paste, wait, shop, attention } = await withShops();
  await paste(...[1, 2, 3].map(socks), ...[1, 2, 3, 4].map(lamb));
  await wait();
  shop.answer = () => new Response("<h1>Everything is new!</h1>");
  await paste(...[4, 5, 6, 7].map(socks));
  await wait();
  expect(await attention()).toEqual([]);
  await paste(socks(8));
  await wait();
  expect(await attention()).toEqual(["shops_failing"]);
  // Whoever switched it off knows that.
  vi.stubEnv("SHOPS", "ikea_de");
  expect(await attention()).toEqual([]);
});
