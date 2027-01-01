import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { REST_AFTER_FAILURE } from "../lib/translations.ts";

/** What the Worker brings back. It says nothing about ideas that were edited or deleted meanwhile. */
export const finish = internalMutation({
  args: {
    ideas: v.array(
      v.object({
        id: v.string(),
        ticket: v.string(),
        texts: v.array(v.object({ from: v.string(), to: v.string() })),
        /** Nothing is missing any more of what the Worker had taken. */
        isComplete: v.boolean(),
      }),
    ),
  },
  handler: async (ctx, { ideas }): Promise<void> => {
    for (const { id, ticket, texts, isComplete } of ideas) {
      const rowId = ctx.db.normalizeId("translations", id);
      const row = rowId && (await ctx.db.get("translations", rowId));
      if (row?.ticket !== ticket) continue;
      const added = texts.map(({ from, to }) => ({ from, to: to === from ? null : to }));
      await ctx.db.patch("translations", row._id, {
        texts: [...row.texts, ...added],
        ticket: null,
        restsUntil: isComplete ? 0 : Date.now() + REST_AFTER_FAILURE,
      });
    }
  },
});
