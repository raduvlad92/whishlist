import { v } from "convex/values";
import { COMMITMENT_ACTIONS, type CommitmentAction } from "../../shared/commitments.ts";
import type { ConflictCode, Receipt } from "../../shared/contracts.ts";
import { publicKind } from "../../shared/kinds.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  findSession,
  type OpenShare,
  openReceipt,
  openShare,
  RECEIPT_GRANT_LIFETIME,
} from "./access.ts";

/**
 * What all changes by guests have in common. Each one carries a request key, so sending it again
 * can only repeat the first answer.
 */

type Refused = { outcome: "conflict"; code: ConflictCode } | { outcome: "unavailable" };
export const unavailable: Refused = { outcome: "unavailable" };
export const conflict = (code: ConflictCode): Refused => ({ outcome: "conflict", code });

export type TakeResult =
  | { outcome: "reserved"; receipt: Receipt; sessionExpiresAt: number }
  | Refused;
export type ChangeResult = { outcome: "changed"; receipt: Receipt } | Refused;

function findOperation(ctx: MutationCtx, session: Doc<"guestSessions">, requestKey: string) {
  return ctx.db
    .query("operations")
    .withIndex("by_session_and_key", (q) =>
      q.eq("sessionId", session._id).eq("requestKey", requestKey),
    )
    .unique();
}

export const takeArgs = {
  sessionDigest: v.string(),
  publicId: v.string(),
  wishId: v.string(),
  view: v.string(),
  requestKey: v.string(),
};
type TakeArgs = Record<keyof typeof takeArgs, string>;

type Attempt = OpenShare & {
  session: Doc<"guestSessions">;
  wish: Doc<"wishes">;
  selection: Doc<"shareSelections">;
  requestKey: string;
  payload: string;
  now: number;
};

/** Checks everything about an attempt to take something on that does not depend on what it is. */
export async function beginTaking(
  ctx: MutationCtx,
  { requestKey, ...args }: TakeArgs,
  /** What exactly the guest wants. The same key can't be used for anything else. */
  chosen: string | number,
): Promise<{ answer: TakeResult } | { attempt: Attempt }> {
  const now = Date.now();
  const session = await findSession(ctx, args.sessionDigest, now);
  if (!session) return { answer: unavailable };

  // A retry comes first and is authorised by its receipt, not by the link. The link may have
  // been revoked since, and the guest still needs to learn that their first attempt went through.
  const payload = JSON.stringify([args.publicId, args.wishId, chosen]);
  const earlier = await findOperation(ctx, session, requestKey);
  if (earlier) {
    if (earlier.payload !== payload) return { answer: conflict("request_key_reused") };
    const receipt = await openReceipt(ctx, session, earlier.commitmentId, now);
    if (!receipt) return { answer: unavailable };
    return { answer: { outcome: "reserved", receipt, sessionExpiresAt: session.expiresAt } };
  }

  const open = await openShare(ctx, session, args.publicId, now);
  if (!open || open.share.role !== "guest") return { answer: unavailable };
  const wishId = ctx.db.normalizeId("wishes", args.wishId);
  if (!wishId) return { answer: unavailable };
  const selection = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", open.share._id).eq("wishId", wishId))
    .unique();
  if (!selection) return { answer: unavailable };
  if (selection.view !== args.view) return { answer: conflict("changed") };
  const wish = await ctx.db.get("wishes", wishId);
  if (!wish) return { answer: unavailable };
  return { attempt: { session, ...open, wish, selection, requestKey, payload, now } };
}

/** Records what the guest took on, with their permission to manage it. */
export async function commit(
  ctx: MutationCtx,
  { session, share, list, wish, requestKey, payload, now }: Attempt,
  /** As the link shows it. */
  option: Doc<"options">,
  /** Only for a contribution. */
  pledged?: number,
): Promise<Id<"commitments">> {
  const snapshot = {
    wishTitle: wish.title,
    optionLabel: option.label,
    price: option.price,
    kind: publicKind(wish.kind),
    terms: wish.terms,
    offers: option.offers,
    listTitle: list.title,
  };
  const commitmentId = await ctx.db.insert("commitments", {
    wishId: wish._id,
    optionId: option._id,
    shareId: share._id,
    ...(pledged !== undefined && { pledged }),
    state: "reserved",
    revision: 1,
    snapshot,
  });
  const sessionId = session._id;
  await ctx.db.insert("operations", { sessionId, requestKey, payload, commitmentId });
  const expiresAt = now + RECEIPT_GRANT_LIFETIME;
  await ctx.db.insert("receiptGrants", { sessionId, commitmentId, wishId: wish._id, expiresAt });
  await ctx.db.patch("guestSessions", sessionId, { expiresAt });
  return commitmentId;
}

/** Call this last, because the answer says how things stand after everything that was written. */
export async function taken(
  ctx: MutationCtx,
  { session, now }: Attempt,
  commitmentId: Id<"commitments">,
): Promise<TakeResult> {
  const receipt = await openReceipt(ctx, session, commitmentId, now);
  const sessionExpiresAt = now + RECEIPT_GRANT_LIFETIME;
  return { outcome: "reserved", receipt: receipt!, sessionExpiresAt };
}

export const changeArgs = {
  sessionDigest: v.string(),
  receiptId: v.string(),
  revision: v.number(),
  requestKey: v.string(),
};
type ChangeArgs = { [name in keyof typeof changeArgs]: name extends "revision" ? number : string };

type Edit = {
  session: Doc<"guestSessions">;
  receipt: Receipt;
  commitment: Doc<"commitments">;
  requestKey: string;
  payload: string;
  now: number;
};

/**
 * Checks everything about a change to a receipt that does not depend on what changes. Only the
 * receipt gives permission, never a list link.
 */
export async function beginChange(
  ctx: MutationCtx,
  { requestKey, ...args }: ChangeArgs,
  change: string | number,
): Promise<{ answer: ChangeResult } | { edit: Edit }> {
  const now = Date.now();
  const session = await findSession(ctx, args.sessionDigest, now);
  const commitmentId = ctx.db.normalizeId("commitments", args.receiptId);
  if (!session || !commitmentId) return { answer: unavailable };
  const receipt = await openReceipt(ctx, session, commitmentId, now);
  const commitment = await ctx.db.get("commitments", commitmentId);
  if (!receipt || !commitment) return { answer: unavailable };

  const payload = JSON.stringify([change, args.receiptId, args.revision]);
  const earlier = await findOperation(ctx, session, requestKey);
  if (earlier) {
    if (earlier.payload !== payload) return { answer: conflict("request_key_reused") };
    return { answer: { outcome: "changed", receipt } };
  }
  if (receipt.readOnly) return { answer: conflict("read_only") };
  if (receipt.revision !== args.revision) return { answer: conflict("receipt_changed") };
  return { edit: { session, receipt, commitment, requestKey, payload, now } };
}

/** What a request did to something that the guest already had. Null if it took something new. */
export function changeIn(payload: string): CommitmentAction | "amount" | null {
  const [first] = JSON.parse(payload) as [string | number];
  if (typeof first === "number") return "amount";
  return COMMITMENT_ACTIONS.find((action) => action === first) ?? null;
}

export async function amend(
  ctx: MutationCtx,
  { session, commitment, requestKey, payload }: Edit,
  changed: Partial<Pick<Doc<"commitments">, "state" | "pledged">> & { guestName?: undefined },
): Promise<void> {
  const { _id: commitmentId, revision } = commitment;
  await ctx.db.patch("commitments", commitmentId, { ...changed, revision: revision + 1 });
  const sessionId = session._id;
  await ctx.db.insert("operations", { sessionId, requestKey, payload, commitmentId });
}

/** Call this last, for the same reason as `taken`. */
export async function amended(
  ctx: MutationCtx,
  { session, commitment, now }: Edit,
): Promise<ChangeResult> {
  const receipt = await openReceipt(ctx, session, commitment._id, now);
  return { outcome: "changed", receipt: receipt! };
}
