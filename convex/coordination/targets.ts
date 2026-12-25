import { v } from "convex/values";
import type { Progress } from "../../shared/contracts.ts";
import { amountInput } from "../../shared/wishes.ts";
import { mutation, query } from "../_generated/server";
import { getGoal, progressOf } from "../lib/pledges.ts";
import { refreshLinks } from "../lib/wishes.ts";
import { findOwnList } from "../owner/account.ts";
import { check, refuse } from "../owner/input.ts";
import { requireWish } from "../owner/wishes.ts";

/**
 * Changing the target of a contribution that people may have pledged for already.
 *
 * It must not go below what was pledged, and saying so gives the total away. So the organiser
 * always sees the total first, after a warning, even if nobody pledged anything. That way, neither
 * the warning nor a refusal says anything that they did not agree to know.
 */

/** The app only asks for this once the organiser has agreed to see it. */
export const review = query({
  args: { wishId: v.string() },
  handler: async (ctx, { wishId }): Promise<Progress | null> => {
    const id = ctx.db.normalizeId("wishes", wishId);
    const wish = id && (await ctx.db.get("wishes", id));
    if (wish?.kind !== "contribution" || !(await findOwnList(ctx, wish.listId))) return null;
    return progressOf(await getGoal(ctx, wish._id));
  },
});

export const change = mutation({
  args: { wishId: v.string(), amountMinor: v.number() },
  handler: async (ctx, { wishId, ...args }): Promise<"changed" | "too_low"> => {
    const wish = await requireWish(ctx, wishId);
    if (wish.kind !== "contribution") throw refuse("not_found");
    const amountMinor = check(amountInput, args.amountMinor);
    const { option, target, pledged } = await getGoal(ctx, wish._id);
    if (amountMinor < pledged) return "too_low";
    await ctx.db.patch("options", option._id, { price: { ...target, amountMinor } });
    await ctx.db.patch("wishes", wish._id, { revision: wish.revision + 1 });
    await refreshLinks(ctx, wish._id);
    return "changed";
  },
});
