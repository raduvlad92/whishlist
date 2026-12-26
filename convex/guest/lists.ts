import { v } from "convex/values";
import { isHeld } from "../../shared/commitments.ts";
import type { GuestWish, ListView, OptionView, RecipientWish } from "../../shared/contracts.ts";
import { publicKind } from "../../shared/kinds.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { LIMITS } from "../../shared/wishes.ts";
import type { Doc } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { getGoal, progressOf } from "../lib/pledges.ts";
import { onLink } from "../lib/shares.ts";
import { getSlot } from "../lib/slots.ts";
import {
  findPledge,
  findSession,
  heldGifts,
  type HeldGift,
  openReceipt,
  openShare,
  wouldSpoil,
} from "./access.ts";

type VisibleWish = { wish: Doc<"wishes">; view: string; options: OptionView[] };

/** Everything the link shows, with nothing about reservations. */
async function visibleWishes(ctx: QueryCtx, share: Doc<"shares">): Promise<VisibleWish[]> {
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id))
    .take(LIMITS.wishesPerList);
  const visible: VisibleWish[] = [];
  for (const selection of selections) {
    const { wishId, optionIds, view } = selection;
    const wish = await ctx.db.get("wishes", wishId);
    if (!wish) continue;
    const options = (await Promise.all(optionIds.map((id) => ctx.db.get("options", id))))
      .flatMap((option) => onLink(share, wish.kind, option, selection) ?? [])
      .sort((a, b) => a.order - b.order)
      .map(({ _id, label, price, offers }) => ({ id: _id, label, price, offers }));
    if (options.length > 0) visible.push({ wish, view, options });
  }
  return visible.sort((a, b) => a.wish.order - b.wish.order);
}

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
const published = ({ _id, kind, title, note, mostWanted, terms }: Doc<"wishes">) => {
  return { id: _id, kind: publicKind(kind), title, note, mostWanted, terms };
};

function forRecipient({ wish, options }: VisibleWish): RecipientWish {
  return { ...published(wish), options };
}

async function forGuest(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  { wish, view, options }: VisibleWish,
  now: number,
): Promise<GuestWish> {
  if (wish.kind === "contribution") {
    const goal = await getGoal(ctx, wish._id);
    const progress = progressOf(goal);
    const base = { ...published(wish), view, options, progress };
    const receipt = await findPledge(ctx, session, wish._id, now);
    if (receipt) return { ...base, status: "mine", receipt };
    const isOpen = progress.missing.amountMinor > 0 && !goal.slot.fault;
    return { ...base, status: isOpen ? "available" : "covered" };
  }
  const base = { ...published(wish), view, options, progress: null };
  const slot = await getSlot(ctx, wish._id);
  // If we contradict ourselves, somebody may have it even though the slot is empty.
  if (!slot.commitmentId) return { ...base, status: slot.fault ? "covered" : "available" };
  const receipt = await openReceipt(ctx, session, slot.commitmentId, now);
  return receipt ? { ...base, status: "mine", receipt } : { ...base, status: "covered" };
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
  args: access,
  handler: async (ctx, args): Promise<ListView | Refused> => {
    const { publicId, sessionDigest, ownerDigest, now } = args;
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    if (!open) return null;
    if (await wouldSpoil(ctx, open, ownerDigest, now)) return "own_list";
    const { share, list } = open;
    const visible = await visibleWishes(ctx, share);
    const common = {
      marker: await marker(ctx, share),
      title: list.title,
      theme: list.theme ?? DEFAULT_THEME,
      greeting: share.greeting,
      language: share.language ?? null,
    };
    if (share.role === "recipient") {
      return { role: "recipient", ...common, wishes: visible.map(forRecipient) };
    }
    const held = (await heldGifts(ctx, session, now)).filter(({ listId }) => listId === list._id);
    const wishes = (
      await Promise.all(visible.map((wish) => forGuest(ctx, session, wish, now)))
    ).map((wish) => noticed(wish, held));
    const shown = new Set(
      wishes.flatMap((wish) => (wish.status === "mine" ? wish.receipt.id : [])),
    );
    const unlistedGifts = held.map(({ receipt }) => receipt).filter(({ id }) => !shown.has(id));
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
