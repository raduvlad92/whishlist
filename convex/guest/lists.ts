import { v } from "convex/values";
import { copiesLeft, isHeld } from "../../shared/commitments.ts";
import type { GuestWish, ListView, RecipientWish } from "../../shared/contracts.ts";
import { publicKind } from "../../shared/kinds.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import type { Doc } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { getGoal, progressOf } from "../lib/pledges.ts";
import { getSlot, holdersOf } from "../lib/slots.ts";
import { sourceOf, translationOf } from "../lib/translations.ts";
import { language } from "../lib/validators.ts";
import {
  findHeld,
  findSession,
  heldGifts,
  type HeldGift,
  openShare,
  ownGift,
  wouldSpoil,
} from "./access.ts";
import { allShown, type ShownWish } from "./shown.ts";

async function marker(ctx: QueryCtx, share: Doc<"shares">): Promise<string> {
  const row = await ctx.db
    .query("shareMarkers")
    .withIndex("by_share_and_commit", (q) => q.eq("shareId", share._id))
    .order("desc")
    .first();
  if (!row) throw new Error("Share has no marker");
  return row.value;
}

/** The only parts of a wish that leave through a link. */
function published({ wish, options }: ShownWish): RecipientWish {
  const { _id: id, kind, title, note, mostWanted, terms, picture = null } = wish;
  return {
    id,
    kind: publicKind(kind),
    title,
    note,
    mostWanted,
    terms,
    picture,
    options: options.map(({ _id, label, price, offers }) => ({ id: _id, label, price, offers })),
  };
}

async function forGuest(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  shown: ShownWish,
  now: number,
): Promise<GuestWish> {
  const { wish, view } = shown;
  if (wish.kind === "contribution") {
    const goal = await getGoal(ctx, wish._id);
    const progress = progressOf(goal);
    const base = { ...published(shown), view, progress, left: null };
    const receipt = await findHeld(ctx, session, wish._id, now);
    if (receipt) return { ...base, status: "mine", receipt };
    const isOpen = progress.missing.amountMinor > 0 && !goal.slot.fault;
    return { ...base, status: isOpen ? "available" : "covered" };
  }
  const slot = await getSlot(ctx, wish._id);
  const { copies = 1 } = wish;
  const left = copiesLeft(copies, holdersOf(slot).length);
  const base = { ...published(shown), view, progress: null, left: copies === 1 ? null : left };
  const receipt = await ownGift(ctx, session, slot, now);
  if (receipt) return { ...base, status: "mine", receipt };
  // If we contradict ourselves, somebody may have it even though the slot is empty.
  return { ...base, status: left === 0 || slot.fault ? "covered" : "available" };
}

/**
 * What the organiser cancelled still has the place of its idea until the guest has seen that. Only
 * if somebody else has the gift by now does it go with the unlisted ones.
 */
function noticed(wish: GuestWish, held: HeldGift[]): GuestWish {
  if (wish.status !== "available") return wish;
  const cancelled = held.find(
    ({ wishId, receipt }) => wishId === wish.id && !isHeld(receipt.state),
  );
  return cancelled ? { ...wish, status: "mine", receipt: cancelled.receipt } : wish;
}

const access = {
  publicId: v.string(),
  sessionDigest: v.string(),
  ownerDigest: v.union(v.string(), v.null()),
  now: v.number(),
};

/** "own_list" means that the organiser has to confirm first. Nothing else is said until then. */
type Refused = "own_list" | null;

export const view = internalQuery({
  args: {
    ...access,
    /** What this guest reads. Null if they left that to the link and their browser. */
    language: v.union(language, v.null()),
    /** What their browser prefers, if it is one of ours. */
    preferred: v.union(language, v.null()),
  },
  handler: async (ctx, args): Promise<ListView | Refused> => {
    const { publicId, sessionDigest, ownerDigest, now } = args;
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    if (!open) return null;
    if (await wouldSpoil(ctx, open, ownerDigest, now)) return "own_list";
    const { share, list } = open;
    const shown = await allShown(ctx, share);
    const common = {
      marker: await marker(ctx, share),
      title: list.title,
      theme: list.theme ?? DEFAULT_THEME,
      cover: list.cover ?? null,
      greeting: share.greeting,
      language: share.language ?? null,
      translation: await translationOf(
        ctx,
        args.language ?? share.language ?? args.preferred ?? "en",
        shown.map(({ wish, options }) => sourceOf(wish, options)),
      ),
    };
    if (share.role === "recipient") {
      return { role: "recipient", ...common, wishes: shown.map(published) };
    }
    const held = (await heldGifts(ctx, session, now)).filter(({ listId }) => listId === list._id);
    const wishes = (await Promise.all(shown.map((wish) => forGuest(ctx, session, wish, now)))).map(
      (wish) => noticed(wish, held),
    );
    const listed = new Set(
      wishes.flatMap((wish) => (wish.status === "mine" ? wish.receipt.id : [])),
    );
    const unlistedGifts = held.map(({ receipt }) => receipt).filter(({ id }) => !listed.has(id));
    return { role: "guest", ...common, wishes, unlistedGifts };
  },
});

/** Cheap check that guests repeat while the page is visible. */
export const version = internalQuery({
  args: access,
  handler: async (ctx, args): Promise<{ marker: string } | Refused> => {
    const { publicId, sessionDigest, ownerDigest, now } = args;
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    if (!open) return null;
    if (await wouldSpoil(ctx, open, ownerDigest, now)) return "own_list";
    return { marker: await marker(ctx, open.share) };
  },
});
