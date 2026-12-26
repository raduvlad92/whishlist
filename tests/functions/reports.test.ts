import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { ReportReason } from "../../shared/reports.ts";
import { type Link, withCap, withTelescope } from "../fixtures/leo.ts";
import { refused, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const { desk } = api.support;

async function withSupport(fixture?: Parameters<typeof withOwners>[0]) {
  vi.stubEnv("SUPPORT_OPERATORS", '["vera"]');
  const context = await withOwners(fixture);
  const { t, wishId } = context;
  const operator = t.withIdentity({ subject: "vera", tokenIdentifier: "clerk|vera" });
  const report = (
    { publicId }: Link,
    sessionDigest: string,
    reason: ReportReason = "shop_link",
    about: string | null = reason === "shop_link" ? wishId : null,
  ) => t.mutation(internal.guest.reports.file, { sessionDigest, publicId, reason, wishId: about });
  const reports = () => t.run((ctx) => ctx.db.query("reports").collect());
  const overview = async () => (await operator.query(desk.overview))!;
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  const sweep = async (task: "reports" | "auditEvents", days: number) =>
    t.mutation(internal.jobs.retention.sweep, {
      task,
      now: Date.now() + days * DAY,
      cursor: null,
    });
  return { ...context, operator, report, reports, overview, attention, sweep };
}

test("a report keeps what is wrong and where, but not who said so", async () => {
  const { links, openAs, report, reports, attention } = await withSupport();
  const parent = await openAs(links.class);
  const other = await openAs(links.class);
  expect(await attention()).toEqual([]);
  expect(await report(links.class, parent.session)).toBe(true);
  expect(await report(links.class, other.session)).toBe(true);
  expect(await report(links.class, other.session, "content")).toBe(true);

  const [shop, content, ...rest] = await reports();
  expect(rest).toEqual([]);
  // Only the shops themselves. The class doesn't see the one that sells Galaxy.
  expect(shop).toMatchObject({
    reason: "shop_link",
    hosts: ["example.com", "toys.example.org"],
    times: 2,
  });
  expect(content).toMatchObject({ reason: "content", hosts: [], times: 1, wishId: null });
  expect(JSON.stringify([shop, content])).not.toContain(parent.session);
  expect(JSON.stringify([shop, content])).not.toContain(other.session);
  expect(JSON.stringify([shop, content])).not.toContain("puzzles/moon");
  expect(await attention()).toEqual(["open_report"]);
});

test("someone with the recipient's link can report it as well", async () => {
  const { links, openAs, report, reports } = await withSupport();
  const { session } = await openAs(links.leo);
  expect(await report(links.leo, session)).toBe(true);
  expect(await reports()).toMatchObject([{ hosts: expect.arrayContaining(["example.net"]) }]);
});

test("only what is on an open link can be reported", async () => {
  const context = await withSupport(withTelescope);
  const { links, wishes, openAs, report, reports, closeList } = context;
  const { session } = await openAs(links.class);
  // Not this browser's link, not on this link, and no idea at all.
  expect(await report(links.family, session)).toBe(false);
  expect(await report(links.class, session, "shop_link", wishes[1]!.id)).toBe(false);
  expect(await report(links.class, session, "shop_link", "nonsense")).toBe(false);
  expect(await report(links.class, "x".repeat(43))).toBe(false);
  await closeList();
  expect(await report(links.class, session)).toBe(false);
  expect(await reports()).toEqual([]);
});

test("a shop above a link's highest price is not named", async () => {
  const { links, openAs, report, reports, editPuzzle } = await withSupport(withCap);
  const { session } = await openAs(links.class);
  await editPuzzle(({ options }) => ({
    options: options.map((option) =>
      option.label === "Moon"
        ? { ...option, price: { amountMinor: 9900, currency: "EUR" as const } }
        : option,
    ),
  }));
  expect(await report(links.class, session)).toBe(true);
  expect(await reports()).toMatchObject([{ hosts: ["toys.example.org"] }]);
});

test("reports can't pile up", async () => {
  const { t, links, openAs, report, reports } = await withSupport();
  const { session } = await openAs(links.class);
  await report(links.class, session);
  const [{ _id, _creationTime, ...first }] = (await reports()) as [
    Awaited<ReturnType<typeof reports>>[number],
  ];
  await t.run(async (ctx) => {
    for (let count = 1; count < 20; count++) await ctx.db.insert("reports", first);
  });
  // The answer is the same, because there is nothing that the guest could do about it.
  expect(await report(links.class, session, "private")).toBe(true);
  expect(await reports()).toHaveLength(20);
});

test("a stopped link is closed for everyone until it is allowed again", async () => {
  const context = await withSupport();
  const { t, links, listId, owner, operator, exchange, openAs, view, reserve, mine } = context;
  const { report, overview, attention } = context;
  const parent = await openAs(links.class);
  const aunt = await openAs(links.family);
  const result = await reserve(links.class, parent.session, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  await report(links.class, aunt.session);
  await report(links.class, parent.session);
  await report(links.class, parent.session, "content");
  const { publicId } = links.class;
  expect((await overview()).reported).toMatchObject([
    { publicId, reports: [{ reason: "content" }, { reason: "shop_link", times: 1 }] },
  ]);

  await operator.mutation(desk.suspend, { publicId });
  expect(await view(links.class, parent.session)).toBeNull();
  expect(await exchange(links.class)).toBeNull();
  expect(await overview()).toMatchObject({
    attention: [],
    reported: [],
    suspended: [publicId],
    log: [{ action: "suspended", subject: publicId, operator: "vera" }],
  });
  expect(await attention()).toEqual([]);
  // Nothing else is affected: the other link, and what was chosen through this one.
  expect(await aunt.see()).toMatchObject({ role: "guest" });
  expect(await mine(parent.session)).toMatchObject([{ id: result.receipt.id, state: "reserved" }]);

  const own = async () => {
    const shares = await owner.query(api.owner.shares.forList, { listId });
    return shares.map(({ label, suspended }) => [label, suspended]);
  };
  expect(await own()).toContainEqual(["Class parents", true]);
  expect(await own()).toContainEqual(["Family", false]);
  const { _id: shareId } = (await t.run((ctx) =>
    ctx.db
      .query("shares")
      .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
      .unique(),
  ))!;
  expect(await owner.query(api.owner.shares.get, { shareId })).toMatchObject({ suspended: true });

  await operator.mutation(desk.restore, { publicId });
  expect(await parent.see()).toMatchObject({ role: "guest" });
  expect(await own()).toContainEqual(["Class parents", false]);
  expect((await overview()).suspended).toEqual([]);
});

test("a change is still approved for a link that is stopped at the moment", async () => {
  const { links, operator, openAs, editPuzzle } = await withSupport();
  const { publicId } = links.class;
  const { see } = await openAs(links.class);
  await operator.mutation(desk.suspend, { publicId });
  // An answer without this link would be out of date.
  await expect(editPuzzle(() => ({ title: "Another puzzle" }), [])).rejects.toMatchObject(
    refused("links_changed"),
  );
  await editPuzzle(() => ({ title: "Another puzzle" }));
  await operator.mutation(desk.restore, { publicId });
  expect((await see()).wishes[0]!.title).toBe("Another puzzle");
});

test("a report without a reason is put aside", async () => {
  const { links, openAs, operator, report, reports, overview } = await withSupport();
  const { session, see } = await openAs(links.class);
  const { publicId } = links.class;
  await report(links.class, session);
  await operator.mutation(desk.dismiss, { publicId });
  expect(await see()).toMatchObject({ role: "guest" });
  expect((await overview()).reported).toEqual([]);
  // If it is reported again, somebody has to look again.
  await report(links.class, session);
  expect((await overview()).reported).toMatchObject([{ publicId, reports: [{ times: 1 }] }]);
  expect(await reports()).toMatchObject([{ resolution: "dismissed" }, { resolution: null }]);
});

test("nobody else can use the support page", async () => {
  const context = await withSupport();
  const { t, links, owner, stranger, overview } = context;
  const { publicId } = links.class;
  const id = await t.run(async (ctx) => {
    const account = await ctx.db.query("accounts").first();
    return ctx.db.insert("deletionLedger", {
      tokenIdentifier: "clerk|gone",
      accountId: account!._id,
      requestedAt: Date.now(),
      erasedAt: Date.now(),
      receipt: "secret-receipt",
    });
  });
  const missing = refused("not_found");
  for (const someone of [t, owner, stranger]) {
    expect(await someone.query(desk.overview)).toBeNull();
    expect(await someone.query(desk.failure, { requestId: "any" })).toBeNull();
    for (const act of [desk.suspend, desk.restore, desk.dismiss]) {
      await expect(someone.mutation(act, { publicId })).rejects.toMatchObject(missing);
    }
    await expect(someone.mutation(desk.retry, { job: "retention" })).rejects.toMatchObject(missing);
    await expect(someone.mutation(desk.signInRemoved, { id })).rejects.toMatchObject(missing);
  }
  expect((await overview()).log).toEqual([]);

  vi.stubEnv("SUPPORT_OPERATORS", undefined);
  expect(await context.operator.query(desk.overview)).toBeNull();
});

test("the support page never says what is on a list or who is behind it", async () => {
  const context = await withSupport(withTelescope);
  const { links, openAs, operator, reserve, leaveName, report, overview } = context;
  const { session } = await openAs(links.family);
  const result = await reserve(links.family, session, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  await leaveName(session, result.receipt, "Maria");
  await report(links.family, session);
  await operator.mutation(desk.suspend, { publicId: links.class.publicId });
  const text = JSON.stringify(await overview());
  expect(text).toContain("example.com");
  for (const secret of [
    /Leo/,
    /puzzle/i,
    /telescope/i,
    /Maria/,
    /Class parents/,
    /Family/,
    /Thanks for coming/,
    /Moon|Mars|Galaxy/,
    /https?:/,
    /"owner"/,
    new RegExp(links.family.secret),
    new RegExp(session),
  ]) {
    expect(text).not.toMatch(secret);
  }
});

test("an operator finds a failed request and starts a job again", async () => {
  const { t, operator, overview } = await withSupport();
  const failure = { requestId: "0b9f", route: "POST /api/guest/pledges" };
  await t.mutation(internal.health.recordFailure, failure);
  expect(await operator.query(desk.failure, { requestId: "0b9f" })).toMatchObject(failure);
  expect(await operator.query(desk.failure, { requestId: "0b9e" })).toBeNull();
  expect((await overview()).failures).toMatchObject([failure]);

  await operator.mutation(desk.retry, { job: "consistency" });
  for (let round = 0; round < 30; round++) {
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
  }
  expect(await overview()).toMatchObject({
    jobs: [{ job: "consistency", finishedAt: expect.any(Number) }],
    log: [{ action: "retried", subject: "consistency" }],
  });
});

test("a sign-in that was removed by hand is not mentioned any more", async () => {
  const { t, operator, overview } = await withSupport();
  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "stranger" });
  expect((await overview()).removals).toMatchObject([{ user: "stranger", isErased: false }]);
  for (let round = 0; round < 30; round++) {
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
  }
  const [left] = (await overview()).removals;
  expect(left).toMatchObject({ user: "stranger", isErased: true });
  await operator.mutation(desk.signInRemoved, { id: left!.id });
  expect(await overview()).toMatchObject({
    removals: [],
    log: [{ action: "sign_in_removed", subject: null }],
  });
});

test("reports go with the list, and what was decided goes after 90 days", async () => {
  const { t, links, openAs, operator, report, reports, overview, sweep } = await withSupport();
  const { session } = await openAs(links.class);
  const { publicId } = links.class;
  await report(links.class, session);
  await sweep("reports", 400);
  expect(await reports()).toHaveLength(1);
  await operator.mutation(desk.dismiss, { publicId });
  await sweep("reports", 89);
  await sweep("auditEvents", 89);
  expect(await reports()).toHaveLength(1);
  expect((await overview()).log).toHaveLength(1);
  await sweep("reports", 91);
  await sweep("auditEvents", 91);
  expect(await reports()).toEqual([]);
  expect((await overview()).log).toEqual([]);

  await report(links.class, session);
  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "owner" });
  for (let round = 0; round < 60; round++) {
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
  }
  expect(await reports()).toEqual([]);
});
