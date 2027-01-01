import { v } from "convex/values";
import { wishInput } from "../shared/wishes.ts";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, internalQuery } from "./_generated/server";
import { divide, insertShare, newOpaqueValue, selectWish } from "./lib/shares.ts";
import { offer } from "./lib/validators.ts";
import { holdersOf } from "./lib/slots.ts";
import { sourceOf } from "./lib/translations.ts";
import { insertWish, optionsOf } from "./lib/wishes.ts";
import schema from "./schema.ts";

/** Fixtures for checks and local demos. Refuses to run in production. */
function assertNotProduction() {
  if (env.APP_ENV !== "local" && env.APP_ENV !== "test") {
    throw new Error("Test functions are disabled in this environment");
  }
}

const wishFields = schema.tables.wishes.validator.fields;
const optionFields = schema.tables.options.validator.fields;
const shareFields = schema.tables.shares.validator.fields;

export const seedList = internalMutation({
  args: {
    ownerToken: v.string(),
    profileName: v.string(),
    title: v.string(),
    /** As if somebody had read all of it in English before, and it was English already. */
    isEnglish: v.optional(v.boolean()),
    wishes: v.array(
      v.object({
        kind: wishFields.kind,
        title: wishFields.title,
        note: wishFields.note,
        mostWanted: wishFields.mostWanted,
        terms: wishFields.terms,
        tags: wishFields.tags,
        copies: wishFields.copies,
        options: v.array(
          v.object({
            label: optionFields.label,
            price: optionFields.price,
            offers: v.array(offer.omit("id")),
          }),
        ),
      }),
    ),
    shares: v.array(
      v.object({
        role: shareFields.role,
        label: shareFields.label,
        greeting: shareFields.greeting,
        cap: shareFields.cap,
        follows: shareFields.follows,
        publicId: shareFields.publicId,
        secretDigest: shareFields.secretDigest,
        /** Options to show with all their shops, by label. Other wishes stay off this link. */
        optionLabels: v.array(v.string()),
      }),
    ),
  },
  handler: async (ctx, { ownerToken, profileName, title, isEnglish, wishes, shares }) => {
    assertNotProduction();
    const existing = await ctx.db
      .query("accounts")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", ownerToken))
      .unique();
    const accountId =
      existing?._id ?? (await ctx.db.insert("accounts", { tokenIdentifier: ownerToken }));
    const profileId = await ctx.db.insert("profiles", { accountId, displayName: profileName });
    const listId = await ctx.db.insert("lists", {
      accountId,
      profileId,
      title,
      currency: "EUR",
      occasionDate: null,
      draftKey: newOpaqueValue(),
      state: "active",
      closedAt: null,
      revision: 1,
    });
    const seeded: { id: Id<"wishes">; rows: Doc<"options">[] }[] = [];
    for (const { options, ...fields } of wishes) {
      const input = options.map(({ offers, ...option }) => ({
        id: null,
        ...option,
        offers: offers.map((offer) => ({ id: null, ...offer })),
      }));
      const id = await insertWish(ctx, listId, wishInput.parse({ ...fields, options: input }));
      const rows = await optionsOf(ctx, id);
      seeded.push({ id, rows });
      if (!isEnglish) continue;
      const wish = (await ctx.db.get("wishes", id))!;
      await ctx.db.insert("translations", {
        accountId,
        of: id,
        language: "en",
        texts: sourceOf(wish, rows).texts.map((from) => ({ from, to: null })),
        ticket: null,
        restsUntil: 0,
      });
    }
    for (const { optionLabels, ...share } of shares) {
      const selected = seeded.map(({ id: wishId, rows }) => {
        const options = rows.filter(({ label }) => optionLabels.includes(label));
        return {
          wishId,
          optionIds: options.map(({ _id }) => _id),
          offerIds: options.flatMap(({ offers }) => offers.map(({ id }) => id)),
        };
      });
      const shown = selected.filter(({ optionIds }) => optionIds.length > 0);
      await insertShare(
        ctx,
        { listId, draftKey: newOpaqueValue(), expiresAt: null, ...share },
        shown,
      );
    }
    return {
      listId,
      wishes: seeded.map(({ id, rows }) => ({
        id,
        options: Object.fromEntries(rows.map(({ label, _id }) => [label, _id])),
      })),
    };
  },
});

export const setShare = internalMutation({
  args: {
    publicId: v.string(),
    state: v.optional(shareFields.state),
    version: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
  },
  handler: async (ctx, { publicId, ...changes }) => {
    assertNotProduction();
    const share = await ctx.db
      .query("shares")
      .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
      .unique();
    await ctx.db.patch("shares", share!._id, changes);
  },
});

/** Makes it look as if a list had been closed at that moment. */
export const setClosed = internalMutation({
  args: { listId: v.id("lists"), closedAt: v.number() },
  handler: async (ctx, { listId, closedAt }) => {
    assertNotProduction();
    await ctx.db.patch("lists", listId, { state: "closed", closedAt });
  },
});

/** Forgets emails that no test waits for any more. They soon add up to all that we send in a day. */
export const forgetOldMails = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertNotProduction();
    const aMinuteAgo = Date.now() - 60 * 1000;
    const mails = await ctx.db
      .query("outbox")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", aMinuteAgo))
      .take(1000);
    for (const { _id } of mails) await ctx.db.delete("outbox", _id);
  },
});

export const removeOption = internalMutation({
  args: { publicId: v.string(), wishId: v.id("wishes"), optionId: v.id("options") },
  handler: async (ctx, { publicId, wishId, optionId }) => {
    assertNotProduction();
    const share = await ctx.db
      .query("shares")
      .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
      .unique();
    const selection = await ctx.db
      .query("shareSelections")
      .withIndex("by_share_and_wish", (q) => q.eq("shareId", share!._id).eq("wishId", wishId))
      .unique();
    const optionIds = selection!.optionIds.filter((id) => id !== optionId);
    const { offerIds } = selection!;
    const { kind } = (await ctx.db.get("wishes", wishId))!;
    const { shown } = divide(share!, kind, await optionsOf(ctx, wishId), { optionIds, offerIds });
    await selectWish(ctx, share!._id, { wishId, ...shown });
  },
});

/** Reads the raw truth behind a wish, to compare with what guests were told. */
export const inspectWish = internalQuery({
  args: { wishId: v.id("wishes") },
  handler: async (ctx, { wishId }) => {
    assertNotProduction();
    const slots = await ctx.db
      .query("wishSlots")
      .withIndex("by_wish", (q) => q.eq("wishId", wishId))
      .collect();
    const commitments = await ctx.db
      .query("commitments")
      .withIndex("by_wish", (q) => q.eq("wishId", wishId))
      .collect();
    const [slot] = slots;
    const holders = slots.flatMap((one) => (one.commitmentId ? holdersOf(one) : [null]));
    return { holders, pledged: slot?.pledged ?? 0, commitments };
  },
});

export const inspectPicture = internalQuery({
  args: { pictureId: v.id("pictures") },
  handler: (ctx, { pictureId }) => {
    assertNotProduction();
    return ctx.db.get("pictures", pictureId);
  },
});

/** So that it is time for it again. */
export const forgetJob = internalMutation({
  args: { job: v.string() },
  handler: async (ctx, { job }): Promise<null> => {
    assertNotProduction();
    const run = await ctx.db
      .query("jobRuns")
      .withIndex("by_job", (q) => q.eq("job", job))
      .unique();
    if (run) await ctx.db.delete("jobRuns", run._id);
    return null;
  },
});
