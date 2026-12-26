import { type Infer, v } from "convex/values";
import { type Comeback, type Counts, type Outcome, sumOf } from "../../shared/figures.ts";
import type { Attention } from "../../shared/health.ts";
import type { Pause } from "../../shared/pauses.ts";
import type { ReportReason } from "../../shared/reports.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx, query, type QueryCtx } from "../_generated/server";
import { findAttention } from "../health.ts";
import { allPauses } from "../lib/pauses.ts";
import type { auditAction } from "../lib/validators.ts";
import { refuse } from "../owner/input.ts";
import { actAsOperator, findOperator } from "./access.ts";

/** Everything that an operator can see and do. */

const MANY = 100;
const LATEST = 20;

type Report = {
  reason: ReportReason;
  /** The shops of the idea that it is about. */
  hosts: string[];
  times: number;
  firstAt: number;
  lastAt: number;
};
type Failure = { requestId: string; route: string; at: number };

/** How the app was used. At first, there are fewer days than a month has. */
type Figures = {
  firstDay: string;
  lastDay: string;
  week: Counts;
  month: Counts;
  /** About four weeks as well, but the ones that ended a week earlier. */
  outcome: Outcome;
  /** The same, for the ones that ended 30 days earlier. */
  comeback: Comeback;
};

type Desk = {
  /** What is switched off. */
  pauses: Pause[];
  attention: Attention[];
  /** Links with open reports. The public ID is in the address, and opens nothing by itself. */
  reported: { publicId: string; reports: Report[] }[];
  suspended: string[];
  jobs: { job: string; startedAt: number; finishedAt: number | null }[];
  /** Deleted accounts of which something is left. */
  removals: { id: Id<"deletionLedger">; user: string; requestedAt: number; isErased: boolean }[];
  failures: Failure[];
  figures: Figures | null;
  log: {
    action: Infer<typeof auditAction>;
    subject: string | null;
    operator: string;
    at: number;
  }[];
};

/** Null for everyone who is not an operator. */
export const overview = query({
  args: {},
  handler: async (ctx): Promise<Desk | null> => {
    if (!(await findOperator(ctx))) return null;
    const suspended = await ctx.db
      .query("shares")
      .withIndex("by_suspended", (q) => q.eq("suspended", true))
      .order("desc")
      .take(MANY);
    const jobs = await ctx.db.query("jobRuns").withIndex("by_job").collect();
    const failures = await ctx.db.query("failures").order("desc").take(LATEST);
    const events = await ctx.db.query("auditEvents").order("desc").take(LATEST);
    return {
      pauses: allPauses(),
      attention: await findAttention(ctx, Date.now()),
      reported: await reportedLinks(ctx),
      suspended: suspended.map(({ publicId }) => publicId),
      jobs: jobs.map(({ job, startedAt, finishedAt }) => ({ job, startedAt, finishedAt })),
      removals: await unfinishedRemovals(ctx),
      failures: failures.map(describeFailure),
      figures: await figures(ctx),
      log: events.map(({ action, subject, operator, _creationTime: at }) => {
        return { action, subject, operator, at };
      }),
    };
  },
});

const WEEK = 7;
const MONTH = 28;
/** Until it is known which organisers came back. */
const FOLLOWED = 31;

async function figures(ctx: QueryCtx): Promise<Figures | null> {
  const days = await ctx.db
    .query("dailyFigures")
    .withIndex("by_day")
    .order("desc")
    .take(MONTH + FOLLOWED);
  const [last] = days;
  if (!last) return null;
  const counted = days.slice(0, MONTH);
  const counts = counted.map((day) => day.counts);
  const outcomes = days.slice(0, MONTH + WEEK).flatMap(({ outcome }) => outcome ?? []);
  const comebacks = days.flatMap(({ comeback }) => comeback ?? []);
  return {
    firstDay: counted.at(-1)!.day,
    lastDay: last.day,
    week: sumOf(counts.slice(0, WEEK)),
    month: sumOf(counts),
    outcome: {
      shared: outcomes.reduce((sum, { shared }) => sum + shared, 0),
      chosen: outcomes.reduce((sum, { chosen }) => sum + chosen, 0),
    },
    comeback: {
      organisers: comebacks.reduce((sum, { organisers }) => sum + organisers, 0),
      returned: comebacks.reduce((sum, { returned }) => sum + returned, 0),
    },
  };
}

const describeFailure = ({ requestId, route, _creationTime: at }: Doc<"failures">): Failure => ({
  requestId,
  route,
  at,
});

async function reportedLinks(ctx: QueryCtx): Promise<Desk["reported"]> {
  const open = await ctx.db
    .query("reports")
    .withIndex("by_resolution_and_last", (q) => q.eq("resolution", null))
    .order("desc")
    .take(MANY);
  const links = new Map<Id<"shares">, Report[]>();
  for (const { shareId, reason, hosts, times, lastAt, _creationTime: firstAt } of open) {
    const report = { reason, hosts, times, firstAt, lastAt };
    links.set(shareId, [...(links.get(shareId) ?? []), report]);
  }
  const reported = await Promise.all(
    [...links].map(async ([shareId, reports]) => {
      const share = await ctx.db.get("shares", shareId);
      return share ? [{ publicId: share.publicId, reports }] : [];
    }),
  );
  return reported.flat();
}

async function unfinishedRemovals(ctx: QueryCtx): Promise<Desk["removals"]> {
  const unerased = await ctx.db
    .query("deletionLedger")
    .withIndex("by_erased", (q) => q.eq("erasedAt", null))
    .take(MANY);
  const signInLeft = await ctx.db
    .query("deletionLedger")
    .withIndex("by_receipt", (q) => q.gt("receipt", null))
    .take(MANY);
  const erased = signInLeft.filter(({ erasedAt }) => erasedAt !== null);
  return [...unerased, ...erased].map(({ _id: id, tokenIdentifier, requestedAt, erasedAt }) => ({
    id,
    // Without whoever vouches for them, which is Clerk for everyone.
    user: tokenIdentifier.split("|").at(-1)!,
    requestedAt,
    isErased: erasedAt !== null,
  }));
}

/** What became of a request, by the ID that the answer had. Null if it is not one that failed. */
export const failure = query({
  args: { requestId: v.string() },
  handler: async (ctx, { requestId }): Promise<Failure | null> => {
    if (!(await findOperator(ctx))) return null;
    const found = await ctx.db
      .query("failures")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .first();
    return found && describeFailure(found);
  },
});

async function requireShare(ctx: QueryCtx, publicId: string): Promise<Doc<"shares">> {
  const share = await ctx.db
    .query("shares")
    .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
    .unique();
  if (!share) throw refuse("not_found");
  return share;
}

async function resolve(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  resolution: "suspended" | "dismissed",
): Promise<void> {
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_share_and_resolution", (q) => q.eq("shareId", shareId).eq("resolution", null))
    .collect();
  for (const { _id } of reports) {
    await ctx.db.patch("reports", _id, { resolution, resolvedAt: Date.now() });
  }
}

/** Nobody can open the link until it is restored. Other links of the same list still work. */
export const suspend = mutation({
  args: { publicId: v.string() },
  handler: async (ctx, { publicId }): Promise<null> => {
    await actAsOperator(ctx, "suspended", publicId);
    const { _id } = await requireShare(ctx, publicId);
    await ctx.db.patch("shares", _id, { suspended: true });
    await resolve(ctx, _id, "suspended");
    return null;
  },
});

export const restore = mutation({
  args: { publicId: v.string() },
  handler: async (ctx, { publicId }): Promise<null> => {
    await actAsOperator(ctx, "restored", publicId);
    const { _id } = await requireShare(ctx, publicId);
    await ctx.db.patch("shares", _id, { suspended: undefined });
    return null;
  },
});

/** Nothing is wrong with the link. */
export const dismiss = mutation({
  args: { publicId: v.string() },
  handler: async (ctx, { publicId }): Promise<null> => {
    await actAsOperator(ctx, "dismissed", publicId);
    await resolve(ctx, (await requireShare(ctx, publicId))._id, "dismissed");
    return null;
  },
});

const jobs = {
  retention: internal.jobs.retention.start,
  deletion: internal.jobs.deletion.resume,
  consistency: internal.jobs.consistency.start,
  figures: internal.jobs.figures.start,
};

/** Starts a nightly job now. All of them only do what is left to do. */
export const retry = mutation({
  args: {
    job: v.union(
      v.literal("retention"),
      v.literal("deletion"),
      v.literal("consistency"),
      v.literal("figures"),
    ),
  },
  handler: async (ctx, { job }): Promise<null> => {
    await actAsOperator(ctx, "retried", job);
    await ctx.scheduler.runAfter(0, jobs[job], {});
    return null;
  },
});

/** The operator has deleted a left-over sign-in at Clerk. */
export const signInRemoved = mutation({
  args: { id: v.id("deletionLedger") },
  handler: async (ctx, { id }): Promise<null> => {
    await actAsOperator(ctx, "sign_in_removed", null);
    if (!(await ctx.db.get("deletionLedger", id))) throw refuse("not_found");
    await ctx.db.patch("deletionLedger", id, { receipt: null });
    return null;
  },
});
