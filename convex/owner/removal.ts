import { v } from "convex/values";
import type { JSONWebKeySet } from "jose";
import { TEST_ISSUER } from "../../shared/authProviders.ts";
import { isFresh } from "../../shared/freshSignIn.ts";
import { internal } from "../_generated/api";
import { action, env, mutation, query } from "../_generated/server";
import { isPaused } from "../lib/pauses.ts";
import { findRemoval } from "../lib/removals.ts";
import { refuse } from "./input.ts";

/**
 * How an organiser deletes their account. Their data goes first, see convex/jobs/deletion.ts. After
 * that, their own browser deletes their sign-in at Clerk. We hold no key that could do that for
 * them, because such a key could act as anyone who ever signed in.
 */

/** The public keys of whoever signed the token that Convex has just accepted. */
async function keysOf(issuer: string): Promise<JSONWebKeySet> {
  // Convex only accepts this one where there is no Clerk.
  if (issuer === TEST_ISSUER) return JSON.parse(env.TEST_AUTH_JWKS!) as JSONWebKeySet;
  const response = await fetch(`${issuer}/.well-known/jwks.json`);
  if (!response.ok) throw new Error(`No keys: ${response.status}`);
  return (await response.json()) as JSONWebKeySet;
}

/**
 * Deletes everything, for good. Answers false if they have to confirm that it is them first. Safe
 * to repeat, in case the answer got lost.
 */
export const remove = action({
  args: {
    /** The same one that signs them in, but new. It says how long ago they proved who they are. */
    token: v.string(),
  },
  handler: async (ctx, { token }): Promise<boolean> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    // Restoring a backup could forget about it.
    if (isPaused("everything")) throw refuse("paused");
    if (!(await isFresh(token, identity, await keysOf(identity.issuer)))) return false;
    const { tokenIdentifier } = identity;
    await ctx.runMutation(internal.jobs.deletion.begin, { tokenIdentifier });
    return true;
  },
});

/** Something to show once the sign-in is gone too. Null for everyone who still has an account. */
export const unfinished = query({
  args: {},
  handler: async (ctx): Promise<string | null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const removal = await findRemoval(ctx, identity.tokenIdentifier);
    return removal?.receipt ?? null;
  },
});

/** Nobody is signed in any more at this point, so the receipt has to say who it is about. */
export const signInDeleted = mutation({
  args: { receipt: v.string() },
  handler: async (ctx, { receipt }): Promise<null> => {
    const removal = await ctx.db
      .query("deletionLedger")
      .withIndex("by_receipt", (q) => q.eq("receipt", receipt))
      .unique();
    if (removal) await ctx.db.patch("deletionLedger", removal._id, { receipt: null });
    return null;
  },
});
