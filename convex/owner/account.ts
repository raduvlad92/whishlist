import { v } from "convex/values";
import { digest as digestInput } from "../../shared/contracts.ts";
import { isOpen } from "../../shared/lists.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type QueryCtx } from "../_generated/server";
import { isPaused } from "../lib/pauses.ts";
import { findRemoval } from "../lib/removals.ts";
import { check, refuse } from "./input.ts";

async function findAccount(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not signed in");
  if (isPaused("everything")) throw refuse("paused");
  const { tokenIdentifier } = identity;
  return { tokenIdentifier, account: await accountOf(ctx, tokenIdentifier) };
}

const accountOf = (ctx: QueryCtx, tokenIdentifier: string) =>
  ctx.db
    .query("accounts")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();

/** For requests that came through our Worker, which needs an answer and not an error. */
export async function signedInAccount(ctx: QueryCtx): Promise<Doc<"accounts"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity && accountOf(ctx, identity.tokenIdentifier);
}

/** The signed-in owner. Never accept an owner ID as an argument instead of calling this. */
export async function requireAccount(ctx: QueryCtx): Promise<Doc<"accounts">> {
  const { account } = await findAccount(ctx);
  if (!account) throw new Error("No account");
  return account;
}

/** A list, only if it belongs to the signed-in owner. Someone else's looks like a missing one. */
export async function findOwnList(ctx: QueryCtx, listId: string): Promise<Doc<"lists"> | null> {
  const account = await requireAccount(ctx);
  const id = ctx.db.normalizeId("lists", listId);
  const list = id && (await ctx.db.get("lists", id));
  return list?.accountId === account._id ? list : null;
}

/** A list the signed-in owner may still change. */
export async function requireEditableList(ctx: QueryCtx, listId: string): Promise<Doc<"lists">> {
  const list = await findOwnList(ctx, listId);
  if (!list || !isOpen(list)) throw refuse("not_found");
  return list;
}

/** Called after every sign-in. Creates the account the first time. */
export const ensure = mutation({
  args: {},
  handler: async (ctx): Promise<Id<"accounts">> => {
    const { tokenIdentifier, account } = await findAccount(ctx);
    if (account) return account._id;
    // Another tab may not know yet. It must not bring back an empty account.
    if ((await findRemoval(ctx, tokenIdentifier))?.receipt) throw refuse("account_deleted");
    if (isPaused("accounts")) throw refuse("full");
    return ctx.db.insert("accounts", { tokenIdentifier });
  },
});

const OWNER_SESSION_LIFETIME = 30 * 24 * 60 * 60 * 1000;

/**
 * Remembers whose browser this is, so that opening their own guest link warns them first. The
 * browser holds the token behind this digest in a cookie, which it loses on signing out.
 */
export const rememberBrowser = mutation({
  args: { digest: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const digest = check(digestInput, args.digest);
    const { _id: accountId } = await requireAccount(ctx);
    const expiresAt = Date.now() + OWNER_SESSION_LIFETIME;
    const session = await ctx.db
      .query("ownerSessions")
      .withIndex("by_digest", (q) => q.eq("digest", digest))
      .unique();
    if (session?.accountId === accountId) {
      await ctx.db.patch("ownerSessions", session._id, { expiresAt });
      return null;
    }
    // Whatever the previous account agreed to see says nothing about this one.
    if (session) await ctx.db.delete("ownerSessions", session._id);
    await ctx.db.insert("ownerSessions", { digest, accountId, expiresAt });
    return null;
  },
});
