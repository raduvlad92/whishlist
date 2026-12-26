import type { PaginationOptions, PaginationResult } from "convex/server";
import { type Infer, v } from "convex/values";
import { type Figure, FIGURES, type Outcome } from "../../shared/figures.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "../_generated/server";
import { changeIn } from "../guest/attempts.ts";
import { happened } from "../lib/happened.ts";
import { jobFinished, jobStarted } from "../lib/jobRuns.ts";
import { isOperator, isOperators } from "../lib/operators.ts";

/**
 * Counts how the app was used on each day that is over. It mostly counts what is stored anyway, so
 * using the app writes next to nothing for it. What stays are numbers without any names or IDs.
 * Whatever belongs to operators is left out, see convex/lib/operators.ts.
 */

const JOB = "figures";
const DAY = 24 * 60 * 60 * 1000;
/** Requests and happenings are deleted after seven days, so an earlier day would look too quiet. */
const CATCH_UP = 6;
/** Long enough to find a gift on a list that was just shared. */
const OBSERVED = 7 * DAY;

/** Days are in UTC, such as "2027-03-14". */
const dayOf = (moment: number) => new Date(moment).toISOString().slice(0, 10);
const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Called by the clock, see convex/crons.ts. */
export const start = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    await jobStarted(ctx, JOB);
    await ctx.scheduler.runAfter(0, internal.jobs.figures.count, {});
  },
});

/** Reads without a transaction around everything. Nothing about a day that is over changes much. */
export const count = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    const todo = await ctx.runQuery(internal.jobs.figures.todo, { now: Date.now() });
    for (const day of todo.uncounted) {
      const counts = Object.fromEntries(FIGURES.map((figure) => [figure, 0]));
      for (const source of Object.keys(sources) as Source[]) {
        let cursor: string | null = null;
        do {
          const page: Page = await ctx.runQuery(internal.jobs.figures.read, {
            source,
            day,
            cursor,
          });
          for (const figure of page.found) counts[figure]!++;
          cursor = page.next;
        } while (cursor !== null);
      }
      await ctx.runMutation(internal.jobs.figures.keep, { day, counts });
    }
    for (const day of todo.unobserved) {
      const outcome: Outcome = { shared: 0, chosen: 0 };
      let cursor: string | null = null;
      do {
        const page: Shared = await ctx.runQuery(internal.jobs.figures.firstShared, { day, cursor });
        for (const list of page.lists) {
          outcome.shared++;
          if (await ctx.runQuery(internal.jobs.figures.wasChosenFrom, list)) outcome.chosen++;
        }
        cursor = page.next;
      } while (cursor !== null);
      await ctx.runMutation(internal.jobs.figures.observe, { day, outcome });
    }
    await ctx.runMutation(internal.jobs.figures.finish, {});
  },
});

/** Days that are over and not counted, and days whose new lists have been out for a week. */
export const todo = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }): Promise<{ uncounted: string[]; unobserved: string[] }> => {
    const rows = await ctx.db.query("dailyFigures").withIndex("by_day").order("desc").take(40);
    const latest = rows[0]?.day ?? "";
    const past = Array.from({ length: CATCH_UP }, (_, i) => dayOf(now - (CATCH_UP - i) * DAY));
    return {
      uncounted: past.filter((day) => day > latest),
      unobserved: rows
        .filter(({ day, outcome }) => !outcome && startOf(day) + DAY + OBSERVED <= now)
        .map(({ day }) => day),
    };
  },
});

type Range = { from: number; to: number };
type Read = (
  ctx: QueryCtx,
  range: Range,
  options: PaginationOptions,
) => Promise<PaginationResult<Figure | null>>;

const source = v.union(
  v.literal("accounts"),
  v.literal("lists"),
  v.literal("closedLists"),
  v.literal("wishes"),
  v.literal("batches"),
  v.literal("batchRows"),
  v.literal("lookups"),
  v.literal("shares"),
  v.literal("shareGrants"),
  v.literal("commitments"),
  v.literal("operations"),
  v.literal("outbox"),
  v.literal("happenings"),
);
type Source = Infer<typeof source>;

/** Counts the rows that were added on a day. */
const added =
  <Table extends Exclude<Source, "closedLists">>(
    table: Table,
    figureOf: (row: Doc<Table>) => Figure | null,
    /** Which list a row is about, unless that is gone by now. */
    listOf: (ctx: QueryCtx, row: Doc<Table>) => MaybeList | Promise<MaybeList>,
  ): Read =>
  async (ctx, { from, to }, options) => {
    const rows = await ctx.db
      .query(table as "accounts")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to))
      .paginate(options);
    const page = rows.page.map(async (found) => {
      const row = found as unknown as Doc<Table>;
      const figure = figureOf(row);
      const listId = figure && (await listOf(ctx, row));
      return listId && (await isOperators(ctx, listId)) ? null : figure;
    });
    return { ...rows, page: await Promise.all(page) };
  };

type MaybeList = Id<"lists"> | undefined;
const listOfWish = async (ctx: QueryCtx, wishId: Id<"wishes">): Promise<MaybeList> =>
  (await ctx.db.get("wishes", wishId))?.listId;
const listOfGift = async (
  ctx: QueryCtx,
  { commitmentId }: { commitmentId: Id<"commitments"> },
): Promise<MaybeList> => {
  const commitment = await ctx.db.get("commitments", commitmentId);
  return commitment ? listOfWish(ctx, commitment.wishId) : undefined;
};
const listOfBatch = async (
  ctx: QueryCtx,
  { batchId }: { batchId: Id<"batches"> },
): Promise<MaybeList> => (await ctx.db.get("batches", batchId))?.listId;
const itsList = (_: QueryCtx, { listId }: { listId: Id<"lists"> }) => listId;

const sources: Record<Source, Read> = {
  accounts: added(
    "accounts",
    (account) => (isOperator(account) ? null : "accounts"),
    () => undefined,
  ),
  lists: added(
    "lists",
    () => "lists",
    (_, { _id }) => _id,
  ),
  closedLists: async (ctx, { from, to }, options) => {
    const lists = await ctx.db
      .query("lists")
      .withIndex("by_guests_forgotten_and_closed", (q) =>
        q.eq("guestsForgotten", undefined).gte("closedAt", from).lt("closedAt", to),
      )
      .paginate(options);
    const page = lists.page.map(async ({ _id }) =>
      (await isOperators(ctx, _id)) ? null : ("closed" as const),
    );
    return { ...lists, page: await Promise.all(page) };
  },
  wishes: added("wishes", () => "ideas", itsList),
  batches: added("batches", () => "pastes", itsList),
  batchRows: added("batchRows", ({ url }) => (url ? "pastedLinks" : null), listOfBatch),
  lookups: added("lookups", ({ state }) => pages[state], listOfBatch),
  shares: added("shares", () => "links", itsList),
  shareGrants: added(
    "shareGrants",
    () => "visits",
    async (ctx, { shareId }) => (await ctx.db.get("shares", shareId))?.listId,
  ),
  commitments: added(
    "commitments",
    ({ pledged }) => (pledged === undefined ? "gifts" : "pledges"),
    (ctx, { wishId }) => listOfWish(ctx, wishId),
  ),
  operations: added(
    "operations",
    ({ payload }) => {
      const change = changeIn(payload);
      return change && changes[change];
    },
    listOfGift,
  ),
  outbox: added("outbox", ({ kind, state }) => (state === "sent" ? mails[kind] : null), listOfGift),
  // Left out when they happened, because nothing says which list they were about.
  happenings: added(
    "happenings",
    ({ figure }) => figure,
    () => undefined,
  ),
};

const changes = {
  confirm: "bought",
  release: "released",
  amount: "pledgesChanged",
  // Somebody corrected a slip.
  undo: null,
} as const;

const pages = {
  read: "pagesRead",
  failed: "pagesFailed",
  waiting: null,
  running: null,
  dropped: null,
} as const;

const mails = { link: "linksMailed", reminder: "reminders" } as const;

type Page = { found: Figure[]; next: string | null };

const PAGE = 200;

/** What one kind of row has to say about a day. */
export const read = internalQuery({
  args: { source, day: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { source, day, cursor }): Promise<Page> => {
    const range = { from: startOf(day), to: startOf(day) + DAY };
    const rows = await sources[source](ctx, range, { cursor, numItems: PAGE });
    const found = rows.page.filter((figure) => figure !== null);
    return { found, next: rows.isDone ? null : rows.continueCursor };
  },
});

/** Counting the same day twice, such as when somebody starts the job as well, changes nothing. */
export const keep = internalMutation({
  args: { day: v.string(), counts: v.record(v.string(), v.number()) },
  handler: async (ctx, { day, counts }): Promise<void> => {
    if (!(await findDay(ctx, day))) await ctx.db.insert("dailyFigures", { day, counts });
  },
});

const findDay = (ctx: QueryCtx, day: string) =>
  ctx.db
    .query("dailyFigures")
    .withIndex("by_day", (q) => q.eq("day", day))
    .unique();

type Shared = { lists: { listId: Id<"lists">; since: number }[]; next: string | null };

/** Lists that got their first link for guests on a day. */
export const firstShared = internalQuery({
  args: { day: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { day, cursor }): Promise<Shared> => {
    const from = startOf(day);
    const shares = await ctx.db
      .query("shares")
      .withIndex("by_creation_time", (q) =>
        q.gte("_creationTime", from).lt("_creationTime", from + DAY),
      )
      .paginate({ cursor, numItems: PAGE / 4 });
    const lists: Shared["lists"] = [];
    for (const { listId, role, _creationTime: since } of shares.page) {
      if (role !== "guest" || (await isOperators(ctx, listId))) continue;
      const earlier = await ctx.db
        .query("shares")
        .withIndex("by_list_and_state", (q) => q.eq("listId", listId))
        .filter((q) => q.and(q.eq(q.field("role"), "guest"), q.lt(q.field("_creationTime"), since)))
        .first();
      if (!earlier) lists.push({ listId, since });
    }
    return { lists, next: shares.isDone ? null : shares.continueCursor };
  },
});

/**
 * Whether a guest chose something from a list, or chipped in, within a week. Not if they let go of
 * it again. That is only known by now, so one who did so weeks later is not counted either.
 */
export const wasChosenFrom = internalQuery({
  args: { listId: v.id("lists"), since: v.number() },
  handler: async (ctx, { listId, since }): Promise<boolean> => {
    const wishes = ctx.db
      .query("wishes")
      .withIndex("by_list_and_order", (q) => q.eq("listId", listId));
    for await (const { _id: wishId } of wishes) {
      for (const state of ["reserved", "bought", "cancelled"] as const) {
        const chosen = await ctx.db
          .query("commitments")
          .withIndex("by_wish_and_state", (q) =>
            q
              .eq("wishId", wishId)
              .eq("state", state)
              .lt("_creationTime", since + OBSERVED),
          )
          .first();
        if (chosen) return true;
      }
    }
    return false;
  },
});

export const observe = internalMutation({
  args: { day: v.string(), outcome: v.object({ shared: v.number(), chosen: v.number() }) },
  handler: async (ctx, { day, outcome }): Promise<void> => {
    const row = await findDay(ctx, day);
    if (row) await ctx.db.patch("dailyFigures", row._id, { outcome });
  },
});

export const finish = internalMutation({
  args: {},
  handler: (ctx): Promise<void> => jobFinished(ctx, JOB),
});

/** Somebody tried to choose something and came too late. */
export const recordConflict = internalMutation({
  args: { publicId: v.string() },
  handler: async (ctx, { publicId }): Promise<null> => {
    const share = await ctx.db
      .query("shares")
      .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
      .unique();
    if (share) await happened(ctx, "conflicts", share.listId);
    return null;
  },
});
