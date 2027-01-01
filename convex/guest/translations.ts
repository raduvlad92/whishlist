import { v } from "convex/values";
import type { Taken } from "../../shared/translations.ts";
import { internalMutation } from "../_generated/server";
import { sourceOf, takeTexts } from "../lib/translations.ts";
import { language } from "../lib/validators.ts";
import { findSession, openShare, wouldSpoil } from "./access.ts";
import { allShown } from "./shown.ts";

/** Only what the link shows is translated for its guests, and it counts for the organiser. */
export const take = internalMutation({
  args: {
    publicId: v.string(),
    sessionDigest: v.string(),
    ownerDigest: v.union(v.string(), v.null()),
    language,
  },
  handler: async (ctx, args): Promise<Taken | "own_list" | null> => {
    const { publicId, sessionDigest, ownerDigest, language } = args;
    const now = Date.now();
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    if (!open) return null;
    if (await wouldSpoil(ctx, open, ownerDigest, now)) return "own_list";
    const shown = await allShown(ctx, open.share);
    const sources = shown.map(({ wish, options }) => sourceOf(wish, options));
    return takeTexts(ctx, open.list.accountId, language, sources);
  },
});
