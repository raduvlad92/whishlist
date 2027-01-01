import { v } from "convex/values";
import type { Taken, Translation } from "../../shared/translations.ts";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, query, type QueryCtx } from "../_generated/server";
import { type Source, sourceOf, takeTexts, translationOf } from "../lib/translations.ts";
import { language } from "../lib/validators.ts";
import { listedWishes, optionsOf } from "../lib/wishes.ts";
import { findOwnList, requireAccount, signedInAccount } from "./account.ts";
import { ideasOf, textsIn } from "./privateIdeas.ts";

/**
 * Organisers read their own ideas in their language as well, because many of them come from the page
 * of a shop in another one. They still write and edit the original.
 */

async function onList(ctx: QueryCtx, list: Doc<"lists">): Promise<Source[]> {
  const wishes = await listedWishes(ctx, list._id);
  return Promise.all(wishes.map(async (wish) => sourceOf(wish, await optionsOf(ctx, wish._id))));
}

export const forList = query({
  args: { listId: v.string(), language },
  handler: async (ctx, { listId, language }): Promise<Translation | null> => {
    const list = await findOwnList(ctx, listId);
    return list && translationOf(ctx, language, await onList(ctx, list));
  },
});

export const forPrivateIdeas = query({
  args: { language },
  handler: async (ctx, { language }): Promise<Translation> => {
    const ideas = await ideasOf(ctx, await requireAccount(ctx));
    return translationOf(ctx, language, ideas.map(textsIn));
  },
});

/** Comes through our Worker, which passes the sign-in on and then translates. */
export const take = internalMutation({
  args: {
    /** Null for the private ideas. */
    listId: v.union(v.string(), v.null()),
    language,
  },
  handler: async (ctx, { listId, language }): Promise<Taken | "signed_out" | null> => {
    const account = await signedInAccount(ctx);
    if (!account) return "signed_out";
    const list = listId === null ? null : await findOwnList(ctx, listId);
    if (listId !== null && !list) return null;
    const sources = list
      ? await onList(ctx, list)
      : (await ideasOf(ctx, account)).map(textsIn);
    return takeTexts(ctx, account._id, language, sources);
  },
});
