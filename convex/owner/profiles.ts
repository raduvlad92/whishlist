import { LIMITS } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { refuseMore } from "./input.ts";

export function profilesOf(ctx: QueryCtx, account: Doc<"accounts">): Promise<Doc<"profiles">[]> {
  return ctx.db
    .query("profiles")
    .withIndex("by_account", (q) => q.eq("accountId", account._id))
    .take(LIMITS.profiles + 1);
}

/** Everything for the same nickname belongs to the same person. Needs `tidyProfiles` afterwards. */
export async function profileFor(
  ctx: MutationCtx,
  account: Doc<"accounts">,
  displayName: string,
): Promise<Id<"profiles">> {
  const profiles = await profilesOf(ctx, account);
  const existing = profiles.find((profile) => profile.displayName === displayName);
  return existing?._id ?? ctx.db.insert("profiles", { accountId: account._id, displayName });
}

/**
 * Forgets whoever something was for before, unless something else still is. Then refuses the whole
 * change if there are too many people. In this order, so that a misspelt name can always be fixed.
 */
export async function tidyProfiles(
  ctx: MutationCtx,
  account: Doc<"accounts">,
  before: Id<"profiles"> | null = null,
): Promise<void> {
  if (before) await dropIfUnused(ctx, before);
  if ((await profilesOf(ctx, account)).length > LIMITS.profiles) throw refuseMore("profiles");
}

async function dropIfUnused(ctx: MutationCtx, profileId: Id<"profiles">): Promise<void> {
  for (const table of ["lists", "privateIdeas"] as const) {
    const user = await ctx.db
      .query(table)
      .withIndex("by_profile", (q) => q.eq("profileId", profileId))
      .first();
    if (user) return;
  }
  await ctx.db.delete("profiles", profileId);
}
