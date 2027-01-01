import { v } from "convex/values";
import { textsToRead } from "../../shared/translations.ts";
import { LIMITS, privateIdeaInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type QueryCtx } from "../_generated/server";
import { dropTranslations, keepTranslations, type Source } from "../lib/translations.ts";
import { pictureId, price } from "../lib/validators.ts";
import { requireAccount } from "./account.ts";
import { check, refuse, refuseMore } from "./input.ts";
import { changePicture, release } from "./pictures.ts";
import { profileFor, profilesOf, tidyProfiles } from "./profiles.ts";

/**
 * What an organiser wants to remember for someone. No list and no link refers to it. Copying one to
 * a list means adding a new idea there, so nothing that changes here can reach anyone else.
 */

export function ideasOf(ctx: QueryCtx, account: Doc<"accounts">): Promise<Doc<"privateIdeas">[]> {
  return ctx.db
    .query("privateIdeas")
    .withIndex("by_account", (q) => q.eq("accountId", account._id))
    .order("desc")
    .take(LIMITS.privateIdeas);
}

/** What can be translated. */
export const textsIn = ({ _id, title, details, note }: Doc<"privateIdeas">): Source => ({
  of: _id,
  texts: textsToRead([title, details, note]),
});

/** An idea of the signed-in organiser. Someone else's looks like a missing one. */
async function requireIdea(
  ctx: QueryCtx,
  account: Doc<"accounts">,
  ideaId: string,
  /** The version the organiser was looking at, if it matters. */
  revision?: number,
): Promise<Doc<"privateIdeas">> {
  const id = ctx.db.normalizeId("privateIdeas", ideaId);
  const idea = id && (await ctx.db.get("privateIdeas", id));
  if (idea?.accountId !== account._id) throw refuse("not_found");
  if (revision !== undefined && idea.revision !== revision) throw refuse("conflict");
  return idea;
}

/** All of them, newest first, and everyone the organiser has saved something for. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const account = await requireAccount(ctx);
    const [ideas, profiles] = await Promise.all([ideasOf(ctx, account), profilesOf(ctx, account)]);
    const names = new Map(profiles.map(({ _id, displayName }) => [_id, displayName]));
    return {
      people: profiles.map(({ displayName }) => displayName),
      ideas: ideas.map((idea) => ({
        id: idea._id,
        profileName: names.get(idea.profileId)!,
        title: idea.title,
        details: idea.details,
        price: idea.price,
        url: idea.url,
        picture: idea.picture ?? null,
        note: idea.note,
        date: idea.date,
        tags: idea.tags,
        status: idea.status,
        settledAt: idea.settledAt,
        addedAt: idea._creationTime,
        revision: idea.revision,
      })),
    };
  },
});

const ideaFields = v.object({
  profileName: v.string(),
  title: v.string(),
  details: v.string(),
  price: v.union(price, v.null()),
  url: v.string(),
  note: v.union(v.string(), v.null()),
  date: v.union(v.string(), v.null()),
  tags: v.array(v.string()),
});

export const add = mutation({
  args: { idea: ideaFields, pictureId },
  handler: async (ctx, { pictureId = null, ...args }): Promise<Id<"privateIdeas">> => {
    const account = await requireAccount(ctx);
    const { profileName, ...idea } = check(privateIdeaInput, args.idea);
    if ((await ideasOf(ctx, account)).length >= LIMITS.privateIdeas) {
      throw refuseMore("privateIdeas");
    }
    const ideaId = await ctx.db.insert("privateIdeas", {
      accountId: account._id,
      profileId: await profileFor(ctx, account, profileName),
      ...idea,
      status: "open",
      settledAt: null,
      revision: 1,
    });
    await changePicture(ctx, account._id, null, pictureId, (picture) =>
      ctx.db.patch("privateIdeas", ideaId, { picture }),
    );
    await tidyProfiles(ctx, account);
    return ideaId;
  },
});

export const update = mutation({
  args: { ideaId: v.string(), revision: v.number(), idea: ideaFields, pictureId },
  handler: async (ctx, { ideaId, revision, idea: input, pictureId }): Promise<null> => {
    const account = await requireAccount(ctx);
    const saved = await requireIdea(ctx, account, ideaId, revision);
    const { _id, profileId: before } = saved;
    const { profileName, ...idea } = check(privateIdeaInput, input);
    const profileId = await profileFor(ctx, account, profileName);
    await ctx.db.patch("privateIdeas", _id, { ...idea, profileId, revision: revision + 1 });
    await keepTranslations(ctx, textsIn({ ...saved, ...idea }));
    if (pictureId !== undefined) {
      await changePicture(ctx, account._id, saved.picture, pictureId, (picture) =>
        ctx.db.patch("privateIdeas", _id, { picture }),
      );
    }
    await tidyProfiles(ctx, account, before);
    return null;
  },
});

/** Not part of what the form edits, so this neither needs a revision nor changes it. */
export const setStatus = mutation({
  args: {
    ideaId: v.string(),
    status: v.union(v.literal("open"), v.literal("bought"), v.literal("dismissed")),
  },
  handler: async (ctx, { ideaId, status }): Promise<null> => {
    const idea = await requireIdea(ctx, await requireAccount(ctx), ideaId);
    // Pressing it twice must not change the date.
    if (idea.status === status) return null;
    const settledAt = status === "open" ? null : Date.now();
    await ctx.db.patch("privateIdeas", idea._id, { status, settledAt });
    return null;
  },
});

/** For good, unlike an idea on a list. Nobody else can depend on it. */
export const remove = mutation({
  args: { ideaId: v.string(), revision: v.number() },
  handler: async (ctx, { ideaId, revision }): Promise<null> => {
    const account = await requireAccount(ctx);
    const idea = await requireIdea(ctx, account, ideaId, revision);
    await ctx.db.delete("privateIdeas", idea._id);
    await dropTranslations(ctx, idea._id);
    if (idea.picture) await release(ctx, idea.picture.id);
    await tidyProfiles(ctx, account, idea.profileId);
    return null;
  },
});
