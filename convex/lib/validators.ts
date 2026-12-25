import { v } from "convex/values";

export const currency = v.union(
  v.literal("EUR"),
  v.literal("RON"),
  v.literal("GBP"),
  v.literal("USD"),
);

export const price = v.object({ amountMinor: v.number(), currency });

/** One shop that sells an option. */
export const offer = v.object({
  id: v.string(),
  /** Already checked, and without tracking. */
  url: v.string(),
  /** Null if the option's own price applies here too. */
  price: v.union(price, v.null()),
});
