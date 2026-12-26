import { ConvexError } from "convex/values";
import type { z } from "zod";
import type { Limit, Refusal, RefusalData } from "../../shared/wishes.ts";

export const refuse = (code: Refusal) => new ConvexError<RefusalData>({ code });
/** There are as many of these as anyone can have. */
export const refuseMore = (limit: Limit) => new ConvexError<RefusalData>({ code: "limit", limit });

/** Checks input again with the same schema the form used, so a failure here is not a typo. */
export function check<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) throw refuse("invalid");
  return result.data;
}
