import { v } from "convex/values";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import type { Language } from "../../shared/languages.ts";
import {
  decryptSecret,
  encryptSecret,
  type LinkKeys,
  type LinkVersion,
} from "../../shared/linkCopy.ts";
import type { Price } from "../../shared/money.ts";
import type { Selection } from "../../shared/selection.ts";
import { LIMITS, linkCap, linkExpiry, linkGreeting, linkLabel } from "../../shared/wishes.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  action,
  env,
  internalMutation,
  internalQuery,
  mutation,
  type MutationCtx,
  query,
  type QueryCtx,
} from "../_generated/server";
import {
  allOf,
  approvedBy,
  changeMarker,
  divide,
  holdRest,
  insertShare,
  selectOptions,
  type SelectedWish,
  selectWish,
} from "../lib/shares.ts";
import { happened } from "../lib/happened.ts";
import { isPaused } from "../lib/pauses.ts";
import { language, price } from "../lib/validators.ts";
import { listedWishes, optionsOf, selectionsOf } from "../lib/wishes.ts";
import { findOwnList, requireEditableList } from "./account.ts";
import { check, draftKeyInput, refuse, refuseMore } from "./input.ts";

/** A link of the signed-in owner, whatever its state. */
async function findOwnShare(ctx: QueryCtx, shareId: string): Promise<Doc<"shares"> | null> {
  const id = ctx.db.normalizeId("shares", shareId);
  const share = id && (await ctx.db.get("shares", id));
  return share && (await findOwnList(ctx, share.listId)) ? share : null;
}

/** A link that works and may still be changed. */
async function requireActiveShare(ctx: QueryCtx, shareId: string): Promise<Doc<"shares">> {
  const share = await findOwnShare(ctx, shareId);
  if (share?.state !== "active") throw refuse("not_found");
  await requireEditableList(ctx, share.listId);
  return share;
}

/** The links of a list that work. */
export function activeShares(ctx: QueryCtx, listId: Id<"lists">): Promise<Doc<"shares">[]> {
  return ctx.db
    .query("shares")
    .withIndex("by_list_and_state", (q) => q.eq("listId", listId).eq("state", "active"))
    .take(LIMITS.linksPerList);
}

const selectionOf = (ctx: QueryCtx, share: Doc<"shares">) =>
  ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id))
    .take(LIMITS.wishesPerList);

export const forList = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }) => {
    const list = await findOwnList(ctx, listId);
    if (!list) return [];
    // The newest first, because a phone only has room for some of them beside the ideas.
    const shares = (await activeShares(ctx, list._id)).reverse();
    return Promise.all(
      shares.map(async (share) => {
        const rows = await selectionOf(ctx, share);
        // How much of each idea it shows. An option that was added later is not part of it yet.
        const ideas = rows
          .filter(({ optionIds }) => optionIds.length > 0)
          .map(({ wishId, optionIds, offerIds }) => {
            return { wishId, options: optionIds.length, offers: offerIds.length };
          });
        /** Ideas of which it showed more options until their prices changed. */
        const held = rows
          .filter((row) => row.held && row.held.optionIds.length > 0)
          .map(({ wishId }) => wishId);
        const { _id: id, label, role, expiresAt, cap = null, suspended = false } = share;
        const { follows = false } = share;
        return { id, label, role, expiresAt, cap, suspended, follows, ideas, held };
      }),
    );
  },
});

/**
 * The links with something of an idea, and what was approved for each. The form needs it to ask
 * which of them show a change.
 */
export const forWish = query({
  args: { wishId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("wishes", args.wishId);
    const wish = id && (await ctx.db.get("wishes", id));
    if (!wish || !(await findOwnList(ctx, wish.listId))) return [];
    const selections = await selectionsOf(ctx, wish._id);
    const shares = (await activeShares(ctx, wish.listId)).reverse();
    return shares.flatMap(({ _id, label, role, expiresAt, cap = null, follows = false }) => {
      const row = selections.find(({ shareId }) => shareId === _id);
      if (!row) return [];
      const { optionIds, offerIds } = approvedBy(row);
      const selection: Selection = [...optionIds, ...offerIds];
      return [{ id: _id, label, role, expiresAt, cap, follows, selection }];
    });
  },
});

export const get = query({
  args: { shareId: v.string() },
  handler: async (ctx, { shareId }) => {
    const share = await findOwnShare(ctx, shareId);
    if (!share) return null;
    const { _id: id, listId, label, role, state, version, greeting, expiresAt } = share;
    const { language = null, cap = null, suspended = false, follows = false } = share;
    /** Everything that was approved. The cap may hold some of it back. */
    const selection: Selection = (await selectionOf(ctx, share))
      .map(approvedBy)
      .flatMap(({ optionIds, offerIds }) => [...optionIds, ...offerIds]);
    const details = { label, greeting, expiresAt, language, cap, follows };
    return { id, listId, role, state, version, suspended, ...details, selection };
  },
});

const approval = {
  label: v.string(),
  greeting: v.union(v.string(), v.null()),
  expiresAt: v.union(v.number(), v.null()),
  language: v.union(language, v.null()),
  /** The highest price of anything it shows. */
  cap: v.union(price, v.null()),
  /** Whether new ideas and changes show by themselves. If it is missing, that stays as it is. */
  follows: v.optional(v.boolean()),
  /** Versions of everything the organiser saw in the preview. */
  listRevision: v.number(),
  wishes: v.array(
    v.object({
      wishId: v.string(),
      revision: v.number(),
      optionIds: v.array(v.string()),
      offerIds: v.array(v.string()),
    }),
  ),
};
type Details = {
  label: string;
  greeting: string | null;
  expiresAt: number | null;
  language: Language | null;
  cap: Price | null;
  follows?: boolean | undefined;
};

/** What the organiser said about the link itself. */
const checkDetails = (input: Details): Details => ({
  label: check(linkLabel, input.label),
  greeting: check(linkGreeting, input.greeting),
  expiresAt: check(linkExpiry(Date.now()), input.expiresAt),
  language: input.language,
  cap: check(linkCap, input.cap),
  ...(input.follows !== undefined && { follows: input.follows }),
});

/** From now on, whatever costs too much for a link that follows the list is only waiting. */
async function startFollowing(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const share = (await ctx.db.get("shares", shareId))!;
  if (!share.follows || !share.cap) return;
  for (const { _id, kind } of await listedWishes(ctx, share.listId)) {
    await holdRest(ctx, share, kind, _id, await optionsOf(ctx, _id));
  }
}

type Approval = {
  listRevision: number;
  wishes: { wishId: string; revision: number; optionIds: string[]; offerIds: string[] }[];
};

/** What the organiser approved, provided that nothing changed since they previewed it. */
async function checkApproval(
  ctx: MutationCtx,
  list: Doc<"lists">,
  cap: Price | null,
  { listRevision, wishes }: Approval,
): Promise<SelectedWish[]> {
  const distinct = new Set(wishes.map(({ wishId }) => wishId));
  const isPossible = wishes.length > 0 && wishes.length <= LIMITS.wishesPerList;
  if (!isPossible || distinct.size < wishes.length) throw refuse("invalid");
  if (list.revision !== listRevision) throw refuse("conflict");
  return Promise.all(
    wishes.map(async ({ wishId, revision, optionIds, offerIds }) => {
      const id = ctx.db.normalizeId("wishes", wishId);
      const wish = id && (await ctx.db.get("wishes", id));
      const usable = wish?.listId === list._id && wish.state === "listed";
      if (!usable || wish.revision !== revision) throw refuse("conflict");
      const options = await optionsOf(ctx, wish._id);
      const { shown } = divide({ cap }, wish.kind, options, { optionIds, offerIds });
      // Nothing beyond the cap was in the preview, so nothing beyond it can have been approved.
      const isComplete =
        shown.optionIds.length === optionIds.length && shown.offerIds.length === offerIds.length;
      if (optionIds.length === 0 || !isComplete) throw refuse("invalid");
      return { wishId: wish._id, ...shown };
    }),
  );
}

/** A new secret for a link, in the two forms that are stored. */
async function newSecret(link: LinkVersion) {
  const secret = randomSecret();
  const copy = await encryptSecret(JSON.parse(env.LINK_KEYS) as LinkKeys, link, secret);
  return { secretDigest: await sha256(secret), copy };
}
const storedSecret = { secretDigest: v.string(), copy: v.string() };

const newShare = {
  listId: v.string(),
  /** Chosen once by the form, so that pressing the button again cannot make a second link. */
  draftKey: v.string(),
  role: v.union(v.literal("guest"), v.literal("recipient")),
  ...approval,
};

/** An action, because only actions have real randomness. Mutations use a repeatable imitation. */
export const publish = action({
  args: newShare,
  handler: async (ctx, args): Promise<Id<"shares">> => {
    const publicId = randomSecret().slice(0, 16);
    const secret = await newSecret({ publicId, version: 1 });
    return ctx.runMutation(internal.owner.shares.insert, { ...args, publicId, ...secret });
  },
});

export const insert = internalMutation({
  args: { ...newShare, publicId: v.string(), ...storedSecret },
  handler: async (ctx, { copy, publicId, secretDigest, role, ...args }) => {
    const list = await requireEditableList(ctx, args.listId);
    const draftKey = check(draftKeyInput, args.draftKey);
    const existing = await ctx.db
      .query("shares")
      .withIndex("by_list_and_draft_key", (q) => q.eq("listId", list._id).eq("draftKey", draftKey))
      .unique();
    if (existing) return existing._id;
    if (isPaused("links")) throw refuse("links_paused");

    const details = checkDetails(args);
    const wishes = await checkApproval(ctx, list, details.cap, args);
    if ((await activeShares(ctx, list._id)).length >= LIMITS.linksPerList) {
      throw refuseMore("linksPerList");
    }
    const fields = { listId: list._id, draftKey, role, ...details, publicId };
    const shareId = await insertShare(ctx, { ...fields, secretDigest }, wishes);
    await startFollowing(ctx, shareId);
    await ctx.db.insert("shareSecrets", { shareId, copy });
    // Links only open lists that are in use.
    if (list.state === "draft") await ctx.db.patch("lists", list._id, { state: "active" });
    return shareId;
  },
});

export const update = mutation({
  args: { shareId: v.string(), ...approval },
  handler: async (ctx, { shareId, ...args }): Promise<null> => {
    const share = await requireActiveShare(ctx, shareId);
    const list = await requireEditableList(ctx, share.listId);
    const details = checkDetails(args);
    const wishes = await checkApproval(ctx, list, details.cap, args);
    await ctx.db.patch("shares", share._id, details);
    await selectOptions(ctx, share._id, wishes);
    await startFollowing(ctx, share._id);
    // Guests notice these, so a page that is open has to load them again. A cap can hide a price
    // without hiding anything else.
    const { greeting, language = null, cap = null } = share;
    const isSameCap =
      details.cap?.amountMinor === cap?.amountMinor && details.cap?.currency === cap?.currency;
    if (details.greeting !== greeting || details.language !== language || !isSameCap) {
      await changeMarker(ctx, share._id);
    }
    return null;
  },
});

/**
 * Puts one idea on a link, with everything that belongs to it now and is within the cap, or takes
 * it off. For organisers who are looking at the idea already and don't want to go through the whole
 * link again.
 */
export const showWish = mutation({
  args: {
    shareId: v.string(),
    wishId: v.string(),
    /** The version of the idea that the organiser is looking at. */
    revision: v.number(),
    shown: v.boolean(),
  },
  handler: async (ctx, { shareId, wishId, revision, shown }): Promise<null> => {
    const share = await requireActiveShare(ctx, shareId);
    const id = ctx.db.normalizeId("wishes", wishId);
    const wish = id && (await ctx.db.get("wishes", id));
    if (wish?.listId !== share.listId || wish.state !== "listed") throw refuse("not_found");
    if (wish.revision !== revision) throw refuse("conflict");
    const options = shown ? await optionsOf(ctx, wish._id) : [];
    const { shown: selected } = divide(share, wish.kind, options, allOf(options));
    if (shown && selected.optionIds.length === 0) throw refuse("invalid");
    await selectWish(ctx, share._id, { wishId: wish._id, ...selected });
    return null;
  },
});

export const readCopy = internalQuery({
  args: { shareId: v.string() },
  handler: async (ctx, { shareId }) => {
    const { _id, publicId, version } = await requireActiveShare(ctx, shareId);
    const secret = await ctx.db
      .query("shareSecrets")
      .withIndex("by_share", (q) => q.eq("shareId", _id))
      .unique();
    return { publicId, version, copy: secret?.copy ?? null };
  },
});

/** The link itself, to copy again. `secret` is null if only a replacement can help. */
export const reveal = action({
  args: { shareId: v.string() },
  handler: async (ctx, args): Promise<{ publicId: string; secret: string | null }> => {
    const { copy, ...link } = await ctx.runQuery(internal.owner.shares.readCopy, args);
    const keys = JSON.parse(env.LINK_KEYS) as LinkKeys;
    return { publicId: link.publicId, secret: copy && (await decryptSecret(keys, link, copy)) };
  },
});

/**
 * Replaces a link's secret. The old link stops working at once, also for guests who already have
 * the list open. Their gifts stay theirs, because receipts do not depend on the link.
 */
export const rotate = action({
  args: { shareId: v.string(), version: v.number() },
  handler: async (ctx, { shareId, version }): Promise<null> => {
    const { publicId } = await ctx.runQuery(internal.owner.shares.readCopy, { shareId });
    const secret = await newSecret({ publicId, version: version + 1 });
    await ctx.runMutation(internal.owner.shares.replaceSecret, { shareId, version, ...secret });
    return null;
  },
});

export const replaceSecret = internalMutation({
  args: { shareId: v.string(), version: v.number(), ...storedSecret },
  handler: async (ctx, { shareId, version, secretDigest, copy }): Promise<null> => {
    const share = await requireActiveShare(ctx, shareId);
    if (share.version !== version) throw refuse("conflict");
    await ctx.db.patch("shares", share._id, { version: version + 1, secretDigest });
    await deleteCopy(ctx, share._id);
    await ctx.db.insert("shareSecrets", { shareId: share._id, copy });
    return null;
  },
});

/** Turns a link off for good. Repeating it changes nothing. */
export const revoke = mutation({
  args: { shareId: v.string() },
  handler: async (ctx, { shareId }): Promise<null> => {
    const share = await findOwnShare(ctx, shareId);
    if (!share) throw refuse("not_found");
    if (share.state === "active") await happened(ctx, "linksOff", share.listId);
    await turnOff(ctx, share._id);
    return null;
  },
});

async function turnOff(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  await ctx.db.patch("shares", shareId, { state: "revoked" });
  await deleteCopy(ctx, shareId);
}

/** For a list that closes. Its links would lead nowhere anyway, so their secrets can go. */
export async function turnOffAll(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  for (const { _id } of await activeShares(ctx, listId)) await turnOff(ctx, _id);
}

async function deleteCopy(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const old = await ctx.db
    .query("shareSecrets")
    .withIndex("by_share", (q) => q.eq("shareId", shareId))
    .unique();
  if (old) await ctx.db.delete("shareSecrets", old._id);
}
