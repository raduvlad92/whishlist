import type { Infer } from "convex/values";
import { env, type MutationCtx, type QueryCtx } from "../_generated/server";
import type { auditAction } from "../lib/validators.ts";
import { refuse } from "../owner/input.ts";

/**
 * Who may look after the app. They see that something is wrong and can stop a link, but never what
 * is on anybody's list.
 */
export async function findOperator(ctx: QueryCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  const operators = JSON.parse(env.SUPPORT_OPERATORS ?? "[]") as string[];
  return identity && operators.includes(identity.subject) ? identity.subject : null;
}

/** Everyone else learns no more than that there is nothing here. */
async function requireOperator(ctx: QueryCtx): Promise<string> {
  const operator = await findOperator(ctx);
  if (!operator) throw refuse("not_found");
  return operator;
}

/** For everything that an operator changes. There is no way to do it without leaving a trace. */
export async function actAsOperator(
  ctx: MutationCtx,
  action: Infer<typeof auditAction>,
  /** What it was done to, without anything private. */
  subject: string | null,
): Promise<void> {
  const operator = await requireOperator(ctx);
  await ctx.db.insert("auditEvents", { operator, action, subject });
}
