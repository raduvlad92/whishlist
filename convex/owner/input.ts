import { ConvexError } from "convex/values";
import type { z } from "zod";
import type { Refusal } from "../../shared/wishes.ts";

export const refuse = (code: Refusal) => new ConvexError({ code });

/** Checks input again with the same schema the form used, so a failure here is not a typo. */
export function check<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) throw refuse("invalid");
  return result.data;
}
