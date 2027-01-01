import { v } from "convex/values";
import { isOpen, type ListState } from "../../shared/lists.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import {
  firstWishes,
  LIMITS,
  type ListInput,
  listInput,
  type WishInput,
  wishInput,
} from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx, query, type QueryCtx } from "../_generated/server";
import { announceEdit } from "../lib/shares.ts";
import { currency, pictureId, theme } from "../lib/validators.ts";
import { insertWish, listedWishes, type NewWish, optionsOf, wasShared } from "../lib/wishes.ts";
import { findOwnList, requireAccount, requireEditableList } from "./account.ts";
import { giveUpBatches } from "./imports.ts";
import { check, draftKeyInput, refuse, refuseMore } from "./input.ts";
import { changePicture } from "./pictures.ts";
import { profileFor, tidyProfiles } from "./profiles.ts";
import { activeShares, turnOffAll } from "./shares.ts";

/** Lists in any of these states, newest first. */
async function listsIn(
  ctx: QueryCtx,
  account: Doc<"accounts">,
  states: ListState[],
): Promise<Doc<"lists">[]> {
  const byState = await Promise.all(
    states.map((state) =>
      ctx.db
        .query("lists")
        .withIndex("by_account_and_state", (q) => q.eq("accountId", account._id).eq("state", state))
        .take(LIMITS.allLists),
    ),
  );
  return byState.flat().sort((a, b) => b._creationTime - a._creationTime);
}

async function describeList(ctx: QueryCtx, list: Doc<"lists">) {
  const { _id, title, state, occasionDate, closedAt, profileId } = list;
  const profile = await ctx.db.get("profiles", profileId);
  const linkCount = (await activeShares(ctx, _id)).length;
  return {
    id: _id,
    title,
    profileName: profile!.displayName,
    state,
    occasionDate,
    theme: list.theme ?? DEFAULT_THEME,
    cover: list.cover ?? null,
    closedAt,
    linkCount,
    /** For pages that were open before there was a number. */
    hasLinks: linkCount > 0,
  };
}

/** Everything that is not in the archive, newest first. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const account = await requireAccount(ctx);
    const lists = await listsIn(ctx, account, ["draft", "active", "closed"]);
    const archived = await listsIn(ctx, account, ["archived"]);
    return {
      lists: await Promise.all(lists.map((list) => describeList(ctx, list))),
      hasArchive: archived.length > 0,
    };
  },
});

export const archived = query({
  args: {},
  handler: async (ctx) => {
    const lists = await listsIn(ctx, await requireAccount(ctx), ["archived"]);
    return Promise.all(lists.map((list) => describeList(ctx, list)));
  },
});

/** Ordinary editing view. It says nothing about reservations and never reads their tables. */
export const get = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }) => {
    const list = await findOwnList(ctx, listId);
    if (!list) return null;
    const profile = await ctx.db.get("profiles", list.profileId);
    const wishes = await listedWishes(ctx, list._id);
    return {
      id: list._id,
      title: list.title,
      profileName: profile!.displayName,
      currency: list.currency,
      occasionDate: list.occasionDate,
      theme: list.theme ?? DEFAULT_THEME,
      cover: list.cover ?? null,
      state: list.state,
      closedAt: list.closedAt,
      revision: list.revision,
      wishes: await Promise.all(wishes.map((wish) => describeWish(ctx, wish))),
    };
  },
});

async function describeWish(ctx: QueryCtx, wish: Doc<"wishes">) {
  const options = await optionsOf(ctx, wish._id);
  return {
    id: wish._id,
    kind: wish.kind,
    title: wish.title,
    note: wish.note,
    mostWanted: wish.mostWanted,
    terms: wish.terms,
    tags: wish.tags,
    copies: wish.copies ?? 1,
    picture: wish.picture ?? null,
    revision: wish.revision,
    addedAt: wish._creationTime,
    /** Guests may have acted on it, whether or not they did. */
    wasShared: await wasShared(ctx, wish),
    options: options.map(({ _id, label, price, offers }) => ({ id: _id, label, price, offers })),
  };
}

const listFields = {
  title: v.string(),
  profileName: v.string(),
  currency,
  occasionDate: v.union(v.string(), v.null()),
  theme,
};

/** The list that was already made from this draft. The browser may not have heard about it. */
function savedFrom(
  ctx: QueryCtx,
  account: Doc<"accounts">,
  draftKey: string,
): Promise<Doc<"lists"> | null> {
  return ctx.db
    .query("lists")
    .withIndex("by_account_and_draft_key", (q) =>
      q.eq("accountId", account._id).eq("draftKey", draftKey),
    )
    .unique();
}

/** A new list starts as a private draft, whatever it is made from. */
async function insertList(
  ctx: MutationCtx,
  account: Doc<"accounts">,
  draftKey: string,
  { profileName, ...fields }: ListInput & Pick<Doc<"lists">, "cover">,
  wishes: NewWish[],
): Promise<Id<"lists">> {
  const lists = await listsIn(ctx, account, ["draft", "active", "closed", "archived"]);
  if (lists.length >= LIMITS.allLists) throw refuseMore("allLists");
  if (lists.filter(isOpen).length >= LIMITS.lists) throw refuseMore("lists");
  const listId = await ctx.db.insert("lists", {
    accountId: account._id,
    profileId: await profileFor(ctx, account, profileName),
    ...fields,
    draftKey: check(draftKeyInput, draftKey),
    state: "draft",
    closedAt: null,
    revision: 1,
  });
  await tidyProfiles(ctx, account);
  for (const wish of wishes) await insertWish(ctx, listId, wish);
  return listId;
}

/**
 * Saves a draft from someone's browser as a new list. The draft's key makes this safe to repeat:
 * however often it arrives, there is one list.
 */
export const create = mutation({
  args: { draftKey: v.string(), list: v.object(listFields), wishes: v.array(v.string()) },
  handler: async (ctx, { draftKey, ...input }): Promise<Id<"lists">> => {
    const account = await requireAccount(ctx);
    const saved = await savedFrom(ctx, account, draftKey);
    if (saved) return saved._id;
    const wishes = check(firstWishes, input.wishes).map((title): WishInput => {
      const options = [{ id: null, label: "", price: null, offers: [] }];
      const nothing = { note: null, mostWanted: false, terms: [], tags: [] };
      return { kind: "exact", title, ...nothing, copies: 1, options };
    });
    return insertList(ctx, account, draftKey, check(listInput, input.list), wishes);
  },
});

/**
 * Starts a new list with ideas from another one, such as last year's. Only what the organiser wrote
 * comes along. Links, guests and what they chose all belong to the old ideas, and these are new.
 */
export const copy = mutation({
  args: {
    listId: v.string(),
    draftKey: v.string(),
    title: v.string(),
    occasionDate: v.union(v.string(), v.null()),
    wishIds: v.array(v.string()),
  },
  handler: async (ctx, { listId, draftKey, wishIds, ...input }): Promise<Id<"lists">> => {
    const account = await requireAccount(ctx);
    const saved = await savedFrom(ctx, account, draftKey);
    if (saved) return saved._id;
    const source = await findOwnList(ctx, listId);
    if (!source) throw refuse("not_found");
    const profile = await ctx.db.get("profiles", source.profileId);
    const { currency, theme = DEFAULT_THEME, cover = null } = source;
    const profileName = profile!.displayName;
    const list = check(listInput, { ...input, currency, theme, profileName });
    const chosen = new Set(wishIds);
    const wishes = (await listedWishes(ctx, source._id)).filter(({ _id }) => chosen.has(_id));
    return insertList(
      ctx,
      account,
      draftKey,
      { ...list, cover },
      await Promise.all(wishes.map((wish) => contentOf(ctx, wish))),
    );
  },
});

/** What the organiser wrote about an idea, without anything that identifies it. */
async function contentOf(ctx: QueryCtx, wish: Doc<"wishes">): Promise<NewWish> {
  const { kind, title, note, mostWanted, terms, tags, copies, picture = null } = wish;
  const options = (await optionsOf(ctx, wish._id)).map(({ label, price, offers }) => ({
    id: null,
    label,
    price,
    offers: offers.map((offer) => ({ ...offer, id: null })),
  }));
  const fields = { kind, title, note, mostWanted, terms, tags, copies };
  const content = check(wishInput, { ...fields, options });
  // Both show the same files, and whichever is there last keeps them.
  return { ...content, picture };
}

/**
 * Ends a list for everyone at once, for good. It says and does the same whether or not anything was
 * chosen. Guests can look up their own gifts for a while, see convex/guest/access.ts.
 */
export const close = mutation({
  args: { listId: v.string(), archive: v.boolean() },
  handler: async (ctx, { listId, archive }): Promise<null> => {
    const list = await findOwnList(ctx, listId);
    if (!list) throw refuse("not_found");
    // Pressing it twice must not give anyone more time.
    if (!isOpen(list)) return null;
    const state = archive ? "archived" : "closed";
    await ctx.db.patch("lists", list._id, { state, closedAt: Date.now() });
    await turnOffAll(ctx, list._id);
    await giveUpBatches(ctx, list._id);
    return null;
  },
});

/** Moves a closed list out of sight, or back. */
export const setArchived = mutation({
  args: { listId: v.string(), archived: v.boolean() },
  handler: async (ctx, { listId, archived }): Promise<null> => {
    const list = await findOwnList(ctx, listId);
    if (!list) throw refuse("not_found");
    // Closing has consequences for guests, so it never happens along the way.
    if (isOpen(list)) throw refuse("invalid");
    await ctx.db.patch("lists", list._id, { state: archived ? "archived" : "closed" });
    return null;
  },
});

export const update = mutation({
  args: {
    listId: v.string(),
    revision: v.number(),
    list: v.object(listFields),
    coverId: pictureId,
  },
  handler: async (ctx, { listId, revision, list: input, coverId }): Promise<null> => {
    const list = await requireEditableList(ctx, listId);
    if (list.revision !== revision) throw refuse("conflict");
    const { profileName, ...fields } = check(listInput, input);
    const account = await requireAccount(ctx);
    const profileId = await profileFor(ctx, account, profileName);
    await ctx.db.patch("lists", list._id, { ...fields, profileId, revision: revision + 1 });
    const { cover = null, theme = DEFAULT_THEME } = list;
    const hasNewCover = coverId !== undefined && coverId !== (cover?.id ?? null);
    if (hasNewCover) {
      await changePicture(ctx, account._id, cover, coverId, (picture) =>
        ctx.db.patch("lists", list._id, { cover: picture }),
      );
    }
    await tidyProfiles(ctx, account, list.profileId);
    // The only ones of these that people with a link can see.
    if (hasNewCover || fields.title !== list.title || fields.theme !== theme) {
      await announceEdit(ctx, list._id);
    }
    return null;
  },
});
