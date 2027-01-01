import type { PaginationOptions, PaginationResult } from "convex/server";
import { type Infer, v } from "convex/values";
import { KEPT_AFTER_CLOSING } from "../../shared/lists.ts";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { forgetContact } from "../lib/contacts.ts";
import { heldFor } from "../lib/held.ts";
import { jobFinished, jobStarted } from "../lib/jobRuns.ts";
import { release } from "../owner/pictures.ts";
import { deleteLookups } from "./lookups.ts";

/**
 * Deletes what nobody needs any more, once a day. Every sweep goes through its rows page by page,
 * each page in a transaction of its own. If one fails, the others still run, and the next day
 * starts over with whatever is left.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Long after any browser has given up on repeating a request, and after it was counted. */
const REQUEST_LIFETIME = 7 * DAY;
/** With a sweep every day, pasted text is gone within the seven days that we promise. */
const PASTE_LIFETIME = 6 * DAY;
/** Long enough to look into a complaint. */
const FAILURE_LIFETIME = 14 * DAY;
/** What was reported and what operators did, once nothing is left to do about it. */
const RECORD_LIFETIME = 90 * DAY;
/** An organiser who has not decided about a pasted link for this long won't any more. */
const ABANDONED_AFTER = 30 * DAY;
/** As long as the right to manage a gift. Nobody has asked for anything there since. */
const CONTACT_LIFETIME = 365 * DAY;
/** No backup may be older than this. Restoring one needs to know who has left since. */
const BACKUP_LIFETIME = 90 * DAY;

const task = v.union(
  v.literal("closedLists"),
  v.literal("guestSessions"),
  v.literal("ownerSessions"),
  v.literal("shareGrants"),
  v.literal("receiptGrants"),
  v.literal("requests"),
  v.literal("happenings"),
  v.literal("contacts"),
  v.literal("outbox"),
  v.literal("markers"),
  v.literal("finishedPastes"),
  v.literal("abandonedPastes"),
  v.literal("lookups"),
  v.literal("removals"),
  v.literal("failures"),
  v.literal("reports"),
  v.literal("auditEvents"),
);
type Task = Infer<typeof task>;

type Page = Pick<PaginationResult<unknown>, "isDone" | "continueCursor">;
type Sweep = (ctx: MutationCtx, now: number, options: PaginationOptions) => Promise<Page>;

const sweeps: Record<Task, Sweep> = {
  /** Guests can't look anything up on these any more, so nothing has to say who they are. */
  closedLists: async (ctx, now, options) => {
    const lists = await ctx.db
      .query("lists")
      .withIndex("by_guests_forgotten_and_closed", (q) =>
        q
          .eq("guestsForgotten", undefined)
          .gt("closedAt", null)
          .lte("closedAt", now - KEPT_AFTER_CLOSING),
      )
      .paginate(options);
    for (const { _id: listId } of lists.page) {
      await ctx.scheduler.runAfter(0, internal.jobs.retention.forgetGuests, { listId });
    }
    return lists;
  },

  /** A session lasts as long as the longest permission it holds, so nothing in it is valid. */
  guestSessions: async (ctx, now, options) => {
    const sessions = await ctx.db
      .query("guestSessions")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", now))
      .paginate(options);
    for (const { _id: sessionId } of sessions.page) {
      const shareGrants = await ctx.db
        .query("shareGrants")
        .withIndex("by_session_and_share", (q) => q.eq("sessionId", sessionId))
        .collect();
      const receiptGrants = await ctx.db
        .query("receiptGrants")
        .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
        .collect();
      const requests = await ctx.db
        .query("operations")
        .withIndex("by_session_and_key", (q) => q.eq("sessionId", sessionId))
        .collect();
      for (const { _id } of shareGrants) await ctx.db.delete("shareGrants", _id);
      for (const { _id } of receiptGrants) await ctx.db.delete("receiptGrants", _id);
      for (const { _id } of requests) await ctx.db.delete("operations", _id);
      await ctx.db.delete("guestSessions", sessionId);
    }
    return sessions;
  },

  ownerSessions: async (ctx, now, options) => {
    const sessions = await ctx.db
      .query("ownerSessions")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", now))
      .paginate(options);
    for (const { _id: ownerSessionId } of sessions.page) {
      const reveals = await ctx.db
        .query("reveals")
        .withIndex("by_owner_session_and_list", (q) => q.eq("ownerSessionId", ownerSessionId))
        .collect();
      for (const { _id } of reveals) await ctx.db.delete("reveals", _id);
      await ctx.db.delete("ownerSessions", ownerSessionId);
    }
    return sessions;
  },

  shareGrants: async (ctx, now, options) => {
    const grants = await ctx.db
      .query("shareGrants")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", now))
      .paginate(options);
    for (const { _id } of grants.page) await ctx.db.delete("shareGrants", _id);
    return grants;
  },

  receiptGrants: async (ctx, now, options) => {
    const grants = await ctx.db
      .query("receiptGrants")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", now))
      .paginate(options);
    for (const { _id } of grants.page) await ctx.db.delete("receiptGrants", _id);
    return grants;
  },

  requests: async (ctx, now, options) => {
    const requests = await ctx.db
      .query("operations")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - REQUEST_LIFETIME))
      .paginate(options);
    for (const { _id } of requests.page) await ctx.db.delete("operations", _id);
    return requests;
  },

  happenings: async (ctx, now, options) => {
    const happenings = await ctx.db
      .query("happenings")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - REQUEST_LIFETIME))
      .paginate(options);
    for (const { _id } of happenings.page) await ctx.db.delete("happenings", _id);
    return happenings;
  },

  contacts: async (ctx, now, options) => {
    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_used", (q) => q.lte("usedAt", now - CONTACT_LIFETIME))
      .paginate(options);
    for (const { _id } of contacts.page) await ctx.db.delete("contacts", _id);
    return contacts;
  },

  /** Long after the last attempt to send any of them. */
  outbox: async (ctx, now, options) => {
    const mails = await ctx.db
      .query("outbox")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - REQUEST_LIFETIME))
      .paginate(options);
    for (const { _id } of mails.page) await ctx.db.delete("outbox", _id);
    return mails;
  },

  /** Guests only ever compare with the newest value of a link, however old that one is. */
  markers: async (ctx, now, options) => {
    const markers = await ctx.db
      .query("shareMarkers")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - DAY))
      .paginate(options);
    const newest = new Map<Id<"shares">, Id<"shareMarkers"> | undefined>();
    for (const { _id, shareId } of markers.page) {
      if (!newest.has(shareId)) {
        const marker = await ctx.db
          .query("shareMarkers")
          .withIndex("by_share_and_commit", (q) => q.eq("shareId", shareId))
          .order("desc")
          .first();
        newest.set(shareId, marker?._id);
      }
      if (newest.get(shareId) !== _id) await ctx.db.delete("shareMarkers", _id);
    }
    return markers;
  },

  finishedPastes: (ctx, now, options) => deletePastes(ctx, true, now - PASTE_LIFETIME, options),
  abandonedPastes: (ctx, now, options) => deletePastes(ctx, false, now - ABANDONED_AFTER, options),

  /** Those for a form. All others go together with what was pasted. */
  lookups: async (ctx, now, options) => {
    const lookups = await ctx.db
      .query("lookups")
      .withIndex("by_batch", (q) =>
        q.eq("batchId", undefined).lte("_creationTime", now - PASTE_LIFETIME),
      )
      .paginate(options);
    for (const { _id } of lookups.page) await ctx.db.delete("lookups", _id);
    return lookups;
  },

  /** What says that an account was deleted. Unless something about it still has to be done. */
  removals: async (ctx, now, options) => {
    const removals = await ctx.db
      .query("deletionLedger")
      .withIndex("by_erased", (q) => q.gt("erasedAt", null).lte("erasedAt", now - BACKUP_LIFETIME))
      .paginate(options);
    for (const { _id, receipt } of removals.page) {
      if (receipt === null) await ctx.db.delete("deletionLedger", _id);
    }
    return removals;
  },

  failures: async (ctx, now, options) => {
    const failures = await ctx.db
      .query("failures")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - FAILURE_LIFETIME))
      .paginate(options);
    for (const { _id } of failures.page) await ctx.db.delete("failures", _id);
    return failures;
  },

  reports: async (ctx, now, options) => {
    const reports = await ctx.db
      .query("reports")
      .withIndex("by_resolved", (q) =>
        q.gt("resolvedAt", null).lte("resolvedAt", now - RECORD_LIFETIME),
      )
      .paginate(options);
    for (const { _id } of reports.page) await ctx.db.delete("reports", _id);
    return reports;
  },

  auditEvents: async (ctx, now, options) => {
    const events = await ctx.db
      .query("auditEvents")
      .withIndex("by_creation_time", (q) => q.lte("_creationTime", now - RECORD_LIFETIME))
      .paginate(options);
    for (const { _id } of events.page) await ctx.db.delete("auditEvents", _id);
    return events;
  },
};

async function deletePastes(
  ctx: MutationCtx,
  done: boolean,
  untouchedSince: number,
  options: PaginationOptions,
): Promise<Page> {
  const batches = await ctx.db
    .query("batches")
    .withIndex("by_done_and_touched", (q) => q.eq("done", done).lte("touchedAt", untouchedSince))
    .paginate(options);
  for (const { _id: batchId, touchedAt } of batches.page) {
    // One from before we kept this. Its time starts now.
    if (touchedAt === undefined) {
      await ctx.db.patch("batches", batchId, { touchedAt: Date.now() });
      continue;
    }
    await deleteBatch(ctx, batchId);
  }
  return batches;
}

export async function deleteBatch(ctx: MutationCtx, batchId: Id<"batches">): Promise<void> {
  const rows = await ctx.db
    .query("batchRows")
    .withIndex("by_batch_and_position", (q) => q.eq("batchId", batchId))
    .collect();
  for (const { _id } of rows) await ctx.db.delete("batchRows", _id);
  for (const { picture } of rows) if (picture) await release(ctx, picture.id);
  await deleteLookups(ctx, batchId);
  await ctx.db.delete("batches", batchId);
}

const jobOf = (task: Task) => `retention: ${task}`;

/** Called by the clock, see convex/crons.ts. */
export const start = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now();
    for (const task of Object.keys(sweeps) as Task[]) {
      await jobStarted(ctx, jobOf(task));
      await ctx.scheduler.runAfter(0, internal.jobs.retention.sweep, { task, now, cursor: null });
    }
  },
});

const PAGE = 50;

/** One page of a sweep, which then asks for the next one. */
export const sweep = internalMutation({
  args: {
    task,
    /** When the sweep started. A cursor only fits the same question. */
    now: v.number(),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { task, now, cursor }): Promise<void> => {
    const page = await sweeps[task](ctx, now, { cursor, numItems: PAGE });
    if (page.isDone) return jobFinished(ctx, jobOf(task));
    const next = { task, now, cursor: page.continueCursor };
    await ctx.scheduler.runAfter(0, internal.jobs.retention.sweep, next);
  },
});

/** Few, because a contribution can have many pledges. */
const IDEAS_PER_PAGE = 10;
/** Of one idea, in one step. */
const DROPPED = 100;

/**
 * Deletes everything that says who chose what on a list. That something was chosen stays, so that
 * the organiser still knows what was given. What guests let go of was not given, so it goes.
 */
export const forgetGuests = internalMutation({
  args: { listId: v.id("lists"), cursor: v.optional(v.string()) },
  handler: async (ctx, { listId, cursor = null }): Promise<void> => {
    const wishes = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
      .paginate({ cursor, numItems: IDEAS_PER_PAGE });
    let isPageDone = true;
    for (const { _id: wishId } of wishes.page) {
      for (const state of ["released", "cancelled"] as const) {
        const dropped = await ctx.db
          .query("commitments")
          .withIndex("by_wish_and_state", (q) => q.eq("wishId", wishId).eq("state", state))
          .take(DROPPED);
        for (const { _id } of dropped) {
          await dropAccess(ctx, _id);
          await ctx.db.delete("commitments", _id);
        }
        if (dropped.length === DROPPED) isPageDone = false;
      }
      for (const { _id } of await heldFor(ctx, wishId)) {
        await dropAccess(ctx, _id);
        // A link is often for one person only, so it can be as good as a name.
        await ctx.db.patch("commitments", _id, { guestName: undefined, shareId: undefined });
      }
    }
    if (!isPageDone || !wishes.isDone) {
      const next = { listId, cursor: isPageDone ? wishes.continueCursor : (cursor ?? undefined) };
      await ctx.scheduler.runAfter(0, internal.jobs.retention.forgetGuests, next);
    } else if (await ctx.db.get("lists", listId)) {
      await ctx.db.patch("lists", listId, { guestsForgotten: true });
    }
  },
});

/** Takes away every way to look up or change what somebody chose, and where to write to them. */
export async function dropAccess(ctx: MutationCtx, commitmentId: Id<"commitments">): Promise<void> {
  const grants = await ctx.db
    .query("receiptGrants")
    .withIndex("by_commitment", (q) => q.eq("commitmentId", commitmentId))
    .collect();
  const links = await ctx.db
    .query("recoveries")
    .withIndex("by_commitment", (q) => q.eq("commitmentId", commitmentId))
    .collect();
  for (const grant of grants) await ctx.db.delete("receiptGrants", grant._id);
  for (const link of links) await ctx.db.delete("recoveries", link._id);
  await forgetContact(ctx, commitmentId);
}
