import { isHeld } from "../../shared/commitments.ts";
import type { Progress, Receipt } from "../../shared/contracts.ts";
import { KEPT_AFTER_CLOSING } from "../../shared/lists.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { describeMail } from "../lib/contacts.ts";
import { getGoal, progressOf } from "../lib/pledges.ts";
import { isWorking } from "../lib/shares.ts";

const DAY = 24 * 60 * 60 * 1000;
export const SHARE_GRANT_LIFETIME = 30 * DAY;
/** A guest may reserve months ahead, so managing a gift outlives browsing access. */
export const RECEIPT_GRANT_LIFETIME = 365 * DAY;
const MAX_RECEIPTS = 100;

export async function findSession(
  ctx: QueryCtx,
  digest: string,
  now: number,
): Promise<Doc<"guestSessions"> | null> {
  const session = await ctx.db
    .query("guestSessions")
    .withIndex("by_digest", (q) => q.eq("digest", digest))
    .unique();
  return session && session.expiresAt > now ? session : null;
}

export async function findOwnerSession(
  ctx: QueryCtx,
  digest: string,
  now: number,
): Promise<Doc<"ownerSessions"> | null> {
  const session = await ctx.db
    .query("ownerSessions")
    .withIndex("by_digest", (q) => q.eq("digest", digest))
    .unique();
  return session && session.expiresAt > now ? session : null;
}

/**
 * Long enough to look around. Someone who follows their own link weeks later may have forgotten
 * what it shows, so they are asked again.
 */
const REVEAL_LIFETIME = 60 * 60 * 1000;
export const isRevealed = (reveal: Doc<"reveals"> | null, now: number) =>
  reveal !== null && reveal._creationTime + REVEAL_LIFETIME > now;

export function findReveal(
  ctx: QueryCtx,
  { ownerSessionId, listId }: { ownerSessionId: Id<"ownerSessions">; listId: Id<"lists"> },
): Promise<Doc<"reveals"> | null> {
  return ctx.db
    .query("reveals")
    .withIndex("by_owner_session_and_list", (q) =>
      q.eq("ownerSessionId", ownerSessionId).eq("listId", listId),
    )
    .unique();
}

/** True if this link would spoil the surprise for the list's own organiser, who has to agree. */
export async function wouldSpoil(
  ctx: QueryCtx,
  { share, list }: OpenShare,
  ownerDigest: string | null,
  now: number,
): Promise<boolean> {
  // A recipient link never shows what is covered.
  if (share.role === "recipient" || ownerDigest === null) return false;
  const session = await findOwnerSession(ctx, ownerDigest, now);
  if (session?.accountId !== list.accountId) return false;
  const reveal = await findReveal(ctx, { ownerSessionId: session._id, listId: list._id });
  return !isRevealed(reveal, now);
}

export type OpenShare = { share: Doc<"shares">; list: Doc<"lists"> };

/** A link that currently works, whoever is asking. Checked on every single request. */
export async function findUsableShare(
  ctx: QueryCtx,
  publicId: string,
  now: number,
): Promise<OpenShare | null> {
  const share = await ctx.db
    .query("shares")
    .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
    .unique();
  if (!share || !isWorking(share, now)) return null;
  const list = await ctx.db.get("lists", share.listId);
  return list?.state === "active" ? { share, list } : null;
}

/** Whether this session has shown the secret for the current version of the link. */
async function hasOpened(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  share: Doc<"shares">,
  now: number,
): Promise<boolean> {
  const grant = await ctx.db
    .query("shareGrants")
    .withIndex("by_session_and_share", (q) =>
      q.eq("sessionId", session._id).eq("shareId", share._id),
    )
    .unique();
  return grant !== null && grant.expiresAt > now && grant.shareVersion === share.version;
}

/** A working link that this session has opened with the secret for its current version. */
export async function openShare(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  publicId: string,
  now: number,
): Promise<OpenShare | null> {
  const open = await findUsableShare(ctx, publicId, now);
  return open && (await hasOpened(ctx, session, open.share, now)) ? open : null;
}

/** The receipt, if this session is allowed to manage it. */
export async function openReceipt(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  commitmentId: Id<"commitments">,
  now: number,
): Promise<Receipt | null> {
  const grant = await ctx.db
    .query("receiptGrants")
    .withIndex("by_session_and_commitment", (q) =>
      q.eq("sessionId", session._id).eq("commitmentId", commitmentId),
    )
    .unique();
  const held = grant && (await openGrant(ctx, session, grant, now));
  return held && held.receipt;
}

/** The same for a request, which only has what the browser sent. */
export async function openOwn(
  ctx: QueryCtx,
  { sessionDigest, receiptId }: { sessionDigest: string; receiptId: string },
  now: number,
): Promise<{
  session: Doc<"guestSessions">;
  commitmentId: Id<"commitments">;
  receipt: Receipt;
} | null> {
  const session = await findSession(ctx, sessionDigest, now);
  const commitmentId = ctx.db.normalizeId("commitments", receiptId);
  if (!session || !commitmentId) return null;
  const receipt = await openReceipt(ctx, session, commitmentId, now);
  return receipt && { session, commitmentId, receipt };
}

/**
 * What this session has of an idea: its gift, or what it pledged. Only someone who chose it in two
 * browsers and then brought both together has more than one, and gets the one that came last.
 */
export async function findHeld(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  wishId: Id<"wishes">,
  now: number,
): Promise<Receipt | null> {
  const grants = ctx.db
    .query("receiptGrants")
    .withIndex("by_session_and_wish", (q) => q.eq("sessionId", session._id).eq("wishId", wishId))
    .order("desc");
  for await (const grant of grants) {
    const held = await openGrant(ctx, session, grant, now);
    if (held && isHeld(held.receipt.state)) return held.receipt;
  }
  return null;
}

/** What this session has of a gift, if it has one. */
export async function ownGift(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  { wishId, commitmentId }: Doc<"wishSlots">,
  now: number,
): Promise<Receipt | null> {
  if (!commitmentId) return null;
  // Permissions from before there were pledges don't say which idea they are about. Back then, only
  // one person could have it, and that one is still the first.
  return (
    (await openReceipt(ctx, session, commitmentId, now)) ??
    (await findHeld(ctx, session, wishId, now))
  );
}

export type HeldGift = { receipt: Receipt; wishId: Id<"wishes">; listId: Id<"lists"> | null };

/**
 * Everything this session still holds, newest first, whichever links it came through. Also what the
 * organiser cancelled, until the guest has said that they know.
 */
export async function heldGifts(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  now: number,
): Promise<HeldGift[]> {
  const grants = await ctx.db
    .query("receiptGrants")
    .withIndex("by_session", (q) => q.eq("sessionId", session._id))
    .order("desc")
    .take(MAX_RECEIPTS);
  const held = await Promise.all(grants.map((grant) => openGrant(ctx, session, grant, now)));
  return held.filter((gift) => gift !== null).filter(({ receipt }) => receipt.state !== "released");
}

export type Gift = {
  commitment: Doc<"commitments">;
  wish: Doc<"wishes"> | null;
  list: Doc<"lists"> | null;
};

/** What somebody took on, for as long as guests can look that up at all. */
export async function findGift(
  ctx: QueryCtx,
  commitmentId: Id<"commitments">,
  now: number,
): Promise<Gift | null> {
  const commitment = await ctx.db.get("commitments", commitmentId);
  if (!commitment) return null;
  const wish = await ctx.db.get("wishes", commitment.wishId);
  const list = wish && (await ctx.db.get("lists", wish.listId));
  if (list && list.closedAt !== null && list.closedAt + KEPT_AFTER_CLOSING <= now) return null;
  return { commitment, wish, list };
}

async function openGrant(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  grant: Doc<"receiptGrants">,
  now: number,
): Promise<HeldGift | null> {
  if (grant.expiresAt <= now) return null;
  const gift = await findGift(ctx, grant.commitmentId, now);
  if (!gift) return null;
  const { commitment, wish, list } = gift;
  const { wishId } = commitment;
  const isActive = list?.state === "active";
  const share = commitment.shareId && (await ctx.db.get("shares", commitment.shareId));
  const canOpen =
    isActive && share && isWorking(share, now) && (await hasOpened(ctx, session, share, now));
  const isShared = canOpen && commitment.pledged !== undefined;
  const receipt = toReceipt(commitment, {
    readOnly: !isActive,
    withdrawn: wish?.state !== "listed",
    canOpenList: Boolean(canOpen),
    progress: isShared ? progressOf(await getGoal(ctx, wishId)) : null,
    mail: await describeMail(ctx, gift, now),
  });
  return { receipt, wishId, listId: list?._id ?? null };
}

type Circumstances = Pick<Receipt, "readOnly" | "withdrawn" | "mail"> & {
  canOpenList: boolean;
  progress: Progress | null;
};

/** Without the list, all that is left is what the guest agreed to and may still have to change. */
function toReceipt(
  { _id: id, optionId, snapshot, pledged, guestName, ...current }: Doc<"commitments">,
  { canOpenList, progress, ...circumstances }: Circumstances,
): Receipt {
  const { offers = [], listTitle = null, ...agreed } = snapshot;
  const fromList = canOpenList ? { offers, listTitle } : { offers: [], listTitle: null };
  const pledge =
    pledged !== undefined && agreed.price
      ? { amount: { ...agreed.price, amountMinor: pledged }, progress }
      : null;
  const { state, revision } = current;
  const own = { pledge, guestName: guestName ?? null, state, revision };
  return { id, optionId, ...agreed, ...fromList, ...own, ...circumstances };
}
