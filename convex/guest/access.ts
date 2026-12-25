import type { Receipt } from "../../shared/contracts.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

const DAY = 24 * 60 * 60 * 1000;
export const SHARE_GRANT_LIFETIME = 30 * DAY;
/** A guest may reserve months ahead, so managing a gift outlives browsing access. */
export const RECEIPT_GRANT_LIFETIME = 365 * DAY;
/** How long guests can still look up what they chose on a list that was closed. */
const RECEIPT_AFTER_CLOSING = 30 * DAY;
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
  return (await findReveal(ctx, { ownerSessionId: session._id, listId: list._id })) === null;
}

type OpenShare = { share: Doc<"shares">; list: Doc<"lists"> };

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
  if (!share || share.state !== "active") return null;
  if (share.expiresAt !== null && share.expiresAt <= now) return null;
  const list = await ctx.db.get("lists", share.listId);
  return list?.state === "active" ? { share, list } : null;
}

/** A working link that this session has opened with the secret for its current version. */
export async function openShare(
  ctx: QueryCtx,
  session: Doc<"guestSessions">,
  publicId: string,
  now: number,
): Promise<OpenShare | null> {
  const open = await findUsableShare(ctx, publicId, now);
  if (!open) return null;
  const grant = await ctx.db
    .query("shareGrants")
    .withIndex("by_session_and_share", (q) =>
      q.eq("sessionId", session._id).eq("shareId", open.share._id),
    )
    .unique();
  if (!grant || grant.expiresAt <= now || grant.shareVersion !== open.share.version) return null;
  return open;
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
  const held = grant && (await openGrant(ctx, grant, now));
  return held && held.receipt;
}

export type HeldGift = { receipt: Receipt; wishId: Id<"wishes">; listId: Id<"lists"> | null };

/** Everything this session still holds, newest first, whichever links it came through. */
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
  const held = await Promise.all(grants.map((grant) => openGrant(ctx, grant, now)));
  return held.filter((gift) => gift !== null).filter(({ receipt }) => receipt.state !== "released");
}

async function openGrant(
  ctx: QueryCtx,
  grant: Doc<"receiptGrants">,
  now: number,
): Promise<HeldGift | null> {
  if (grant.expiresAt <= now) return null;
  const commitment = await ctx.db.get("commitments", grant.commitmentId);
  if (!commitment) return null;
  const { wishId } = commitment;
  const wish = await ctx.db.get("wishes", wishId);
  const list = wish && (await ctx.db.get("lists", wish.listId));
  if (list && list.closedAt !== null && list.closedAt + RECEIPT_AFTER_CLOSING <= now) return null;
  const receipt = toReceipt(commitment, {
    readOnly: list?.state !== "active",
    withdrawn: wish?.state !== "listed",
  });
  return { receipt, wishId, listId: list?._id ?? null };
}

export function toReceipt(
  { _id, optionId, snapshot, state, revision }: Doc<"commitments">,
  circumstances: Pick<Receipt, "readOnly" | "withdrawn">,
): Receipt {
  return { id: _id, optionId, ...snapshot, state, revision, ...circumstances };
}
