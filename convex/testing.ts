import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { env, internalMutation, internalQuery } from "./_generated/server";
import { newOpaqueValue, setSelectedOptions } from "./lib/shares.ts";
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
    wishes: v.array(
      v.object({
        kind: wishFields.kind,
        title: wishFields.title,
        note: wishFields.note,
        options: v.array(v.object({ label: optionFields.label, price: optionFields.price })),
      }),
    ),
    shares: v.array(
      v.object({
        role: shareFields.role,
        label: shareFields.label,
        greeting: shareFields.greeting,
        publicId: shareFields.publicId,
        secretDigest: shareFields.secretDigest,
        /** Options to show, by label. Wishes with none of them stay off this link. */
        optionLabels: v.array(v.string()),
      }),
    ),
  },
  handler: async (ctx, { ownerToken, profileName, title, wishes, shares }) => {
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
      state: "active",
      revision: 1,
    });
    const seeded: { id: Id<"wishes">; options: Record<string, Id<"options">> }[] = [];
    for (const [order, { options, ...fields }] of wishes.entries()) {
      const id = await ctx.db.insert("wishes", { listId, ...fields, order, revision: 1 });
      await ctx.db.insert("wishSlots", { wishId: id, commitmentId: null });
      const optionIds: Record<string, Id<"options">> = {};
      for (const [position, option] of options.entries()) {
        const fields = { wishId: id, ...option, order: position };
        optionIds[option.label] = await ctx.db.insert("options", fields);
      }
      seeded.push({ id, options: optionIds });
    }
    for (const { optionLabels, ...share } of shares) {
      const shareId = await ctx.db.insert("shares", {
        listId,
        ...share,
        state: "active",
        version: 1,
        expiresAt: null,
      });
      await ctx.db.insert("shareMarkers", { shareId, value: newOpaqueValue() });
      for (const { id: wishId, options } of seeded) {
        const optionIds = optionLabels.flatMap((label) => options[label] ?? []);
        if (optionIds.length === 0) continue;
        const view = newOpaqueValue();
        await ctx.db.insert("shareSelections", { shareId, wishId, optionIds, view });
      }
    }
    return { listId, wishes: seeded };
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

export const setListState = internalMutation({
  args: { listId: v.id("lists"), state: schema.tables.lists.validator.fields.state },
  handler: async (ctx, { listId, state }) => {
    assertNotProduction();
    await ctx.db.patch("lists", listId, { state });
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
    await setSelectedOptions(ctx, selection!, optionIds);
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
    return { holders: slots.map((slot) => slot.commitmentId), commitments };
  },
});
