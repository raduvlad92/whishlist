import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { FIGURES } from "../../shared/figures.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../../shared/serviceToken.ts";
import { type Link, withTelescope } from "../fixtures/leo.ts";
import { party, plainLink, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

beforeEach(() => vi.setSystemTime("2027-03-10T12:00:00Z"));

const none = Object.fromEntries(FIGURES.map((figure) => [figure, 0]));

async function withFigures() {
  const key = { id: "test", secret: randomSecret() };
  vi.stubEnv("SERVICE_KEYS", JSON.stringify({ [key.id]: key.secret }));
  vi.stubEnv("SUPPORT_OPERATORS", '["vera"]');
  const context = await withOwners(withTelescope);
  const { t, links, wishes, view, exchange, reserve } = context;
  /** What the clock does at night. */
  const count = async () => {
    await t.mutation(internal.jobs.figures.start, {});
    for (let round = 0; round < 30; round++) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter(({ state }) => state.kind === "failed")).toEqual([]);
  };
  const days = () => t.run((ctx) => ctx.db.query("dailyFigures").withIndex("by_day").collect());
  const countsOf = async (day: string) => (await days()).find((row) => row.day === day)?.counts;
  /** Four in the morning, some days after the test began. */
  const nightAfter = (day: number) =>
    vi.setSystemTime(Date.parse("2027-03-10T04:00:00Z") + (day + 1) * DAY);

  const fundId = wishes[1]!.id;
  const seen = async (link: Link, session: string, wishId: string) => {
    const list = await view(link, session);
    if (list?.role !== "guest") throw new Error("Expected a guest view");
    return list.wishes.find(({ id }) => id === wishId)!.view;
  };
  const pledge = async (session: string, euros: number) => {
    const result = await t.mutation(internal.guest.pledges.make, {
      publicId: links.family.publicId,
      sessionDigest: session,
      wishId: fundId,
      amountMinor: euros * 100,
      view: await seen(links.family, session, fundId),
      requestKey: randomSecret(),
    });
    if (result.outcome !== "reserved") throw new Error("Could not pledge");
    return result.receipt;
  };
  const take = async (link: Link, label = "Mars") => {
    const session = (await exchange(link))!;
    const result = await reserve(link, session, label);
    if (result.outcome !== "reserved") throw new Error("Could not reserve");
    return { session, receipt: result.receipt };
  };
  /** What the Worker does. */
  const call = async (path: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    const headers = { [SERVICE_TOKEN_HEADER]: await signServiceToken(key, path, body) };
    return (await t.fetch(path, { method: "POST", headers, body })).status;
  };
  const operator = t.withIdentity({ subject: "vera", tokenIdentifier: "clerk|vera" });
  const figures = async () => (await operator.query(api.support.desk.overview, {}))!.figures;
  const extras = { count, days, countsOf, nightAfter, seen, pledge, take, call, figures };
  return { ...context, ...extras, operator, fundId };
}

/** Some of everything that is counted, except for attempts that come too late. */
async function useEverything(context: Awaited<ReturnType<typeof withFigures>>) {
  const { t, links, owner, stranger, exchange, change, issue, recover, take, pledge } = context;
  const maria = await take(links.class);
  const bought = await change(maria.session, maria.receipt, "confirm");
  if (bought.outcome !== "changed") throw new Error("Could not confirm");
  await change(maria.session, bought.receipt, "undo");
  const grandma = (await exchange(links.family))!;
  const promise = await pledge(grandma, 25);
  await t.mutation(internal.guest.pledges.adjust, {
    sessionDigest: grandma,
    receiptId: promise.id,
    amountMinor: 3_000,
    revision: promise.revision,
    requestKey: randomSecret(),
  });
  await recover((await issue(maria.session, maria.receipt))!);
  await t.run(async (ctx) => {
    const commitmentId = ctx.db.normalizeId("commitments", maria.receipt.id)!;
    const contactId = await ctx.db.insert("contacts", {
      commitmentId,
      sealed: "s",
      reference: "K7Q42XMN",
      language: "de",
      remindAt: null,
      usedAt: Date.now(),
    });
    const mail = {
      contactId,
      commitmentId,
      recipient: "r",
      sessionId: null,
      requestKey: null,
      attempts: 1,
      problem: null,
    };
    await ctx.db.insert("outbox", { ...mail, kind: "link", state: "sent" });
    await ctx.db.insert("outbox", { ...mail, kind: "reminder", state: "failed" });
  });
  // The same browser again is not another visit.
  await exchange(links.family, grandma);

  const own = await owner.query(api.owner.shares.forList, { listId: context.listId });
  const classLink = own.find(({ label }) => label === "Class parents")!.id;
  await owner.mutation(api.owner.shares.revoke, { shareId: classLink });
  await owner.mutation(api.owner.shares.revoke, { shareId: classLink });
  await owner.mutation(api.coordination.gifts.reveal, { listId: context.listId });
  await stranger.mutation(api.coordination.gifts.reveal, { listId: context.listId });
  await stranger.mutation(api.owner.lists.create, { draftKey: "a", list: party, wishes: ["Ball"] });
  const text = "A ball https://example.com/ball\nA kite";
  const paste = { listId: context.listId, draftKey: "p", text };
  const batchId = await owner.mutation(api.owner.imports.start, paste);
  await t.run(async (ctx) => {
    const { accountId } = (await ctx.db.get("lists", context.listId))!;
    const page = { batchId, accountId, shop: "tchibo", address: "a" } as const;
    for (const state of ["read", "failed", "dropped"] as const) {
      await ctx.db.insert("lookups", { ...page, state, attempts: 1, dueAt: 0, problem: null });
    }
  });
  await context.closeList();
}

test("a day is counted by what is left of it", async () => {
  const context = await withFigures();
  await useEverything(context);
  context.nightAfter(0);
  await context.count();
  expect(await context.countsOf("2027-03-10")).toEqual({
    accounts: 2,
    lists: 2,
    ideas: 3,
    pastes: 1,
    pastedLinks: 1,
    pagesRead: 1,
    pagesFailed: 1,
    links: 3,
    linksOff: 1,
    visits: 2,
    gifts: 1,
    pledges: 1,
    conflicts: 0,
    bought: 1,
    pledgesChanged: 1,
    released: 0,
    recovered: 1,
    linksMailed: 1,
    reminders: 0,
    reveals: 1,
    closed: 1,
  });
  // Whatever happens later belongs to another day.
  expect(await context.countsOf("2027-03-09")).toEqual(none);
});

test("operators learn nothing about their own lists", async () => {
  const context = await withFigures();
  vi.stubEnv("SUPPORT_OPERATORS", '["vera", "owner"]');
  await useEverything(context);
  context.nightAfter(0);
  await context.count();
  // The other organiser, with a list of their own.
  const others = { ...none, accounts: 1, lists: 1, ideas: 1 };
  expect(await context.countsOf("2027-03-10")).toEqual(others);
});

test("what is kept says neither who it was nor which list", async () => {
  const { count, days, nightAfter, take, links } = await withFigures();
  await take(links.class);
  nightAfter(0);
  await count();
  for (const { _id, _creationTime, day, ...rest } of await days()) {
    expect(day).toMatch(/^2027-03-\d\d$/);
    expect(Object.keys(rest)).toEqual(["counts"]);
    expect(Object.keys(rest.counts).sort()).toEqual([...FIGURES].sort());
    expect(Object.values(rest.counts).every((value) => typeof value === "number")).toBe(true);
  }
});

test("an attempt that comes too late is counted, and still gets its answer", async () => {
  const { t, links, exchange, seen, take, wishId, options, call, ...rest } = await withFigures();
  const late = (await exchange(links.class))!;
  const attempt = {
    publicId: links.class.publicId,
    sessionDigest: late,
    wishId,
    optionId: options["Mars"]!,
    view: await seen(links.class, late, wishId),
    requestKey: randomSecret(),
  };
  await take(links.class);
  expect(await call(servicePaths.reserve, attempt)).toBe(409);
  // An operator's own list. Whoever reads the figures must not learn that somebody wants a gift.
  vi.stubEnv("SUPPORT_OPERATORS", '["owner"]');
  expect(await call(servicePaths.reserve, { ...attempt, requestKey: randomSecret() })).toBe(409);
  vi.stubEnv("SUPPORT_OPERATORS", '["vera"]');
  // Not a conflict, only somebody who may not do this.
  const unknown = { ...attempt, sessionDigest: "x".repeat(43) };
  expect(await call(servicePaths.reserve, unknown)).toBe(404);
  const happenings = await t.run((ctx) => ctx.db.query("happenings").collect());
  expect(happenings).toEqual([
    { _id: expect.any(String), _creationTime: expect.any(Number), figure: "conflicts" },
  ]);
  rest.nightAfter(0);
  await rest.count();
  expect(await rest.countsOf("2027-03-10")).toMatchObject({ gifts: 1, conflicts: 1, visits: 2 });
});

test("each day is counted once, and days that were missed are made up for", async () => {
  const { count, days, nightAfter, take, links, countsOf } = await withFigures();
  const known = async () => (await days()).map(({ day }) => day.slice(5));
  nightAfter(0);
  await count();
  const before = ["03-05", "03-06", "03-07", "03-08", "03-09", "03-10"];
  expect(await known()).toEqual(before);
  await count();
  expect(await known()).toEqual(before);

  // Not today, which is not over.
  await take(links.class);
  await count();
  expect(await known()).toEqual(before);

  nightAfter(3);
  await count();
  expect(await known()).toEqual([...before, "03-11", "03-12", "03-13"]);
  expect(await countsOf("2027-03-11")).toEqual({ ...none, gifts: 1, visits: 1 });
  expect(await countsOf("2027-03-12")).toEqual(none);

  // What a day was like can only be told for as long as its requests are there.
  nightAfter(20);
  await count();
  const latest = ["03-25", "03-26", "03-27", "03-28", "03-29", "03-30"];
  expect((await known()).slice(-7)).toEqual(["03-13", ...latest]);
});

/** Counts every night, up to the one after the given day. */
async function everyNight(
  { nightAfter, count }: Awaited<ReturnType<typeof withFigures>>,
  from: number,
  to: number,
) {
  for (let day = from; day <= to; day++) {
    nightAfter(day);
    await count();
  }
}

test("a week after it was shared, it is known whether a list was of use", async () => {
  const context = await withFigures();
  const { owner, listId, links, take, days, list, closeList } = context;
  await everyNight(context, 0, 0);
  vi.setSystemTime("2027-03-17T11:00:00Z");
  await take(links.class);
  // Another link for the same list does not make it a new one.
  const { revision: listRevision, wishes } = await list();
  const { id: wishId, revision, options } = wishes[0]!;
  await owner.action(api.owner.shares.publish, {
    listId,
    draftKey: "another",
    role: "guest",
    label: "Neighbours",
    ...plainLink,
    listRevision,
    wishes: [{ wishId, revision, optionIds: [options[0]!.id], offerIds: [] }],
  });
  await closeList();

  await everyNight(context, 6, 6);
  expect((await days()).some(({ outcome }) => outcome)).toBe(false);
  await everyNight(context, 7, 14);
  const outcomes = (await days()).flatMap(({ day, outcome }) =>
    outcome ? [{ day, outcome }] : [],
  );
  expect(outcomes.find(({ day }) => day === "2027-03-10")?.outcome).toEqual({
    shared: 1,
    chosen: 1,
  });
  expect(outcomes.filter(({ outcome }) => outcome.shared > 0)).toHaveLength(1);
  expect((await context.figures())!.outcome).toEqual({ shared: 1, chosen: 1 });
});

test.each([
  ["nobody chose anything", async () => undefined],
  [
    "somebody chose something and gave it up again",
    async ({ take, change, links }) => {
      const { session, receipt } = await take(links.class);
      await change(session, receipt, "release");
    },
  ],
  [
    "somebody only came after more than a week",
    async ({ take, links }) => {
      vi.setSystemTime("2027-03-17T12:01:00Z");
      await take(links.class);
    },
  ],
] satisfies [string, (context: Awaited<ReturnType<typeof withFigures>>) => Promise<void>][])(
  "a list was of no use if %s",
  async (_, act) => {
    const context = await withFigures();
    await everyNight(context, 0, 0);
    await act(context);
    await everyNight(context, 7, 7);
    expect((await context.figures())!.outcome).toEqual({ shared: 1, chosen: 0 });
  },
);

test("lists of operators, and lists that only the recipient can see, are not judged", async () => {
  const context = await withFigures();
  const { t, links, take, figures } = context;
  await everyNight(context, 0, 0);
  await take(links.class);
  vi.stubEnv("SUPPORT_OPERATORS", '["vera", "owner"]');
  await everyNight(context, 7, 7);
  expect((await figures())!.outcome).toEqual({ shared: 0, chosen: 0 });

  // The same night again, for an organiser who is nobody special but has no link for guests.
  vi.stubEnv("SUPPORT_OPERATORS", '["vera"]');
  await t.run(async (ctx) => {
    for (const { _id } of await ctx.db.query("dailyFigures").collect()) {
      await ctx.db.patch("dailyFigures", _id, { outcome: undefined });
    }
    for (const { _id } of await ctx.db.query("shares").collect()) {
      await ctx.db.patch("shares", _id, { role: "recipient" });
    }
  });
  await context.count();
  expect((await figures())!.outcome).toEqual({ shared: 0, chosen: 0 });
});

type Act = (context: Awaited<ReturnType<typeof withFigures>>) => Promise<unknown>;

const addIdea: Act = ({ owner, listId }) =>
  owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish("Kite") });
const startList: Act = ({ owner }) =>
  owner.mutation(api.owner.lists.create, { draftKey: "next", list: party, wishes: [] });
const keepForLater: Act = ({ owner }) =>
  owner.mutation(api.owner.privateIdeas.add, {
    idea: {
      profileName: "Anna",
      title: "Ring",
      details: "",
      price: null,
      url: "",
      note: null,
      date: null,
      tags: [],
    },
  });

test.each([
  ["added an idea on the next day", "2027-03-11T00:00:01Z", addIdea, 1],
  ["started a list on the last day", "2027-04-09T23:59:59Z", startList, 1],
  ["only kept an idea for later", "2027-03-20T12:00:00Z", keepForLater, 0],
  ["only added an idea on the same day", "2027-03-10T23:59:59Z", addIdea, 0],
  ["only came back when the 30 days were over", "2027-04-10T00:00:01Z", startList, 0],
  ["did nothing", "2027-03-20T12:00:00Z", async () => undefined, 0],
] satisfies [string, string, Act, number][])(
  "30 days after a list proved useful, it is known whether its organiser came back: %s",
  async (_, moment, act, returned) => {
    const context = await withFigures();
    await context.take(context.links.class);
    const actNow = async () => {
      vi.setSystemTime(moment);
      await act(context);
    };
    const isBeforeNight = moment < "2027-03-11T04";
    if (isBeforeNight) await actNow();
    await everyNight(context, 0, 0);
    if (!isBeforeNight) await actNow();
    await everyNight(context, 29, 29);
    expect((await context.figures())!.comeback).toEqual({ organisers: 0, returned: 0 });
    await everyNight(context, 30, 30);
    expect((await context.figures())!.comeback).toEqual({ organisers: 1, returned });
  },
);

test("each organiser is judged once, by the first of their lists that proved useful", async () => {
  const context = await withFigures();
  const { days, take, links, exchange } = context;
  await everyNight(context, 0, 0);
  vi.setSystemTime("2027-03-12T12:00:00Z");
  await take(links.class);
  await everyNight(context, 2, 4);
  vi.setSystemTime("2027-03-15T12:00:00Z");
  await context.pledge((await exchange(links.family))!, 25);
  await addIdea(context);
  await everyNight(context, 5, 5);
  await everyNight(context, 30, 35);
  const judged = (await days()).filter(({ comeback }) => comeback?.organisers);
  expect(judged.map(({ day, comeback }) => [day, comeback])).toEqual([
    ["2027-03-12", { organisers: 1, returned: 1 }],
  ]);
});

test.each([
  [
    "what somebody chose was given up again",
    async ({ take, change, links }) => {
      const { session, receipt } = await take(links.class);
      await change(session, receipt, "release");
    },
  ],
  [
    "the organiser is an operator",
    async ({ take, links }) => {
      await take(links.class);
      vi.stubEnv("SUPPORT_OPERATORS", '["vera", "owner"]');
    },
  ],
] satisfies [string, Act][])("an organiser is not judged if %s", async (_, act) => {
  const context = await withFigures();
  await act(context);
  await everyNight(context, 0, 0);
  await everyNight(context, 30, 30);
  expect((await context.figures())!.comeback).toEqual({ organisers: 0, returned: 0 });
});

test("a list that was only of use after more than a week says nothing about its organiser", async () => {
  const context = await withFigures();
  await everyNight(context, 0, 7);
  vi.setSystemTime("2027-03-18T12:00:00Z");
  await context.take(context.links.class);
  await everyNight(context, 8, 8);
  await everyNight(context, 38, 38);
  const row = (await context.days()).find(({ day }) => day === "2027-03-18");
  expect(row).toMatchObject({ counts: { gifts: 1 }, comeback: { organisers: 0, returned: 0 } });
});

test("the support page adds up a week and four weeks", async () => {
  const { t, figures, stranger } = await withFigures();
  expect(await figures()).toBeNull();
  await t.run(async (ctx) => {
    for (let day = 1; day <= 30; day++) {
      await ctx.db.insert("dailyFigures", {
        day: `2027-04-${String(day).padStart(2, "0")}`,
        // The first two are before the four weeks.
        counts: { gifts: day <= 2 ? 1000 : 1, visits: day > 23 ? 2 : 0 },
        ...(day <= 23 && { outcome: { shared: 1, chosen: day % 2 } }),
      });
    }
  });
  expect(await figures()).toEqual({
    firstDay: "2027-04-03",
    lastDay: "2027-04-30",
    week: { ...none, gifts: 7, visits: 14 },
    month: { ...none, gifts: 28, visits: 14 },
    outcome: { shared: 23, chosen: 12 },
    comeback: { organisers: 0, returned: 0 },
  });
  expect(await stranger.query(api.support.desk.overview, {})).toBeNull();
});

test("an operator can have missing days counted", async () => {
  const { t, operator, days } = await withFigures();
  await operator.mutation(api.support.desk.retry, { job: "figures" });
  for (let round = 0; round < 30; round++) {
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
  }
  expect(await days()).toHaveLength(6);
});

test("what was only kept to be counted is gone after a week", async () => {
  const { t, owner, listId, count, nightAfter, countsOf } = await withFigures();
  await owner.mutation(api.coordination.gifts.reveal, { listId });
  const sweep = () =>
    t.mutation(internal.jobs.retention.sweep, {
      task: "happenings",
      now: Date.now(),
      cursor: null,
    });
  const left = () => t.run((ctx) => ctx.db.query("happenings").collect());
  nightAfter(5);
  await sweep();
  await count();
  expect(await left()).toHaveLength(1);
  expect(await countsOf("2027-03-10")).toMatchObject({ reveals: 1 });
  nightAfter(7);
  await sweep();
  expect(await left()).toEqual([]);
});
