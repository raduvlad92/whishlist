import { v } from "convex/values";
import { firstWishes, LIMITS, listInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx, query, type QueryCtx } from "../_generated/server";
import { announceEdit } from "../lib/shares.ts";
import { currency } from "../lib/validators.ts";
import { insertWish } from "../lib/wishes.ts";
import { findOwnList, requireAccount, requireEditableList } from "./account.ts";
import { check, refuse } from "./input.ts";

/** Lists in use, newest first. Closed and archived lists are left out. */
async function currentLists(ctx: QueryCtx, account: Doc<"accounts">): Promise<Doc<"lists">[]> {
  const byState = await Promise.all(
    (["draft", "active"] as const).map((state) =>
      ctx.db
        .query("lists")
        .withIndex("by_account_and_state", (q) => q.eq("accountId", account._id).eq("state", state))
        .take(LIMITS.lists),
    ),
  );
  return byState.flat().sort((a, b) => b._creationTime - a._creationTime);
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const lists = await currentLists(ctx, await requireAccount(ctx));
    return Promise.all(
      lists.map(async ({ _id, title, state, occasionDate, profileId }) => {
        const profile = await ctx.db.get("profiles", profileId);
        return { id: _id, title, state, occasionDate, profileName: profile!.displayName };
      }),
    );
  },
});

/** Ordinary editing view. It says nothing about reservations and never reads their tables. */
export const get = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }) => {
    const list = await findOwnList(ctx, listId);
    if (!list) return null;
    const profile = await ctx.db.get("profiles", list.profileId);
    const wishes = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_state_and_order", (q) =>
        q.eq("listId", list._id).eq("state", "listed"),
      )
      .take(LIMITS.wishesPerList);
    return {
      id: list._id,
      title: list.title,
      profileName: profile!.displayName,
      currency: list.currency,
      occasionDate: list.occasionDate,
      state: list.state,
      revision: list.revision,
      wishes: await Promise.all(wishes.map((wish) => describeWish(ctx, wish))),
    };
  },
});

async function describeWish(ctx: QueryCtx, wish: Doc<"wishes">) {
  const options = await ctx.db
    .query("options")
    .withIndex("by_wish_and_order", (q) => q.eq("wishId", wish._id))
    .collect();
  const selection = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wish._id))
    .first();
  return {
    id: wish._id,
    kind: wish.kind,
    title: wish.title,
    note: wish.note,
    revision: wish.revision,
    /** Its type can no longer change, because guests may have acted on it. */
    kindLocked: selection !== null,
    options: options.map(({ _id, label, price }) => ({ id: _id, label, price })),
  };
}

const listFields = {
  title: v.string(),
  profileName: v.string(),
  currency,
  occasionDate: v.union(v.string(), v.null()),
};

/** Lists for the same nickname belong to the same person. */
async function profileFor(
  ctx: MutationCtx,
  account: Doc<"accounts">,
  displayName: string,
): Promise<Id<"profiles">> {
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_account", (q) => q.eq("accountId", account._id))
    .take(LIMITS.profiles);
  const existing = profiles.find((profile) => profile.displayName === displayName);
  if (existing) return existing._id;
  if (profiles.length >= LIMITS.profiles) throw refuse("limit");
  return ctx.db.insert("profiles", { accountId: account._id, displayName });
}

/**
 * Saves a draft from someone's browser as a new list. The draft's key makes this safe to repeat:
 * however often it arrives, there is one list.
 */
export const create = mutation({
  args: { draftKey: v.string(), list: v.object(listFields), wishes: v.array(v.string()) },
  handler: async (ctx, { draftKey, ...input }): Promise<Id<"lists">> => {
    const account = await requireAccount(ctx);
    const existing = await ctx.db
      .query("lists")
      .withIndex("by_account_and_draft_key", (q) =>
        q.eq("accountId", account._id).eq("draftKey", draftKey),
      )
      .unique();
    if (existing) return existing._id;

    const { profileName, ...fields } = check(listInput, input.list);
    const titles = check(firstWishes, input.wishes);
    if ((await currentLists(ctx, account)).length >= LIMITS.lists) throw refuse("limit");
    const listId = await ctx.db.insert("lists", {
      accountId: account._id,
      profileId: await profileFor(ctx, account, profileName),
      ...fields,
      draftKey,
      state: "draft",
      revision: 1,
    });
    for (const title of titles) {
      const options = [{ id: null, label: "", price: null }];
      await insertWish(ctx, listId, { kind: "exact", title, note: null, options });
    }
    return listId;
  },
});

export const update = mutation({
  args: { listId: v.string(), revision: v.number(), list: v.object(listFields) },
  handler: async (ctx, { listId, revision, list: input }): Promise<null> => {
    const list = await requireEditableList(ctx, listId);
    if (list.revision !== revision) throw refuse("conflict");
    const { profileName, ...fields } = check(listInput, input);
    const account = await requireAccount(ctx);
    const profileId = await profileFor(ctx, account, profileName);
    await ctx.db.patch("lists", list._id, { ...fields, profileId, revision: revision + 1 });
    // The title is the only one of these that people with a link can see.
    if (fields.title !== list.title) await announceEdit(ctx, list._id);
    return null;
  },
});
