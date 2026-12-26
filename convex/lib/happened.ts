import type { Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { isOperators } from "./operators.ts";
import type { happening } from "./validators.ts";

/**
 * Keeps that something happened which no other table shows: what it was, and never who did it or
 * which list it was about. Only for counting, see convex/jobs/figures.ts.
 */
export async function happened(
  ctx: MutationCtx,
  figure: Infer<typeof happening>,
  /** Not kept. It only says whether this counts at all. */
  listId: Id<"lists">,
): Promise<void> {
  if (!(await isOperators(ctx, listId))) await ctx.db.insert("happenings", { figure });
}
