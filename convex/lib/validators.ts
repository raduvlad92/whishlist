import { v } from "convex/values";

export const currency = v.union(
  v.literal("EUR"),
  v.literal("RON"),
  v.literal("GBP"),
  v.literal("USD"),
);

export const language = v.union(
  v.literal("en"),
  v.literal("de"),
  v.literal("it"),
  v.literal("ro"),
);

/** What can be wrong with the records about a wish. See convex/lib/faults.ts. */
export const fault = v.union(v.literal("allocation"), v.literal("exposure"));

export const theme = v.union(v.literal("calm"), v.literal("warm"), v.literal("bright"));

export const price = v.object({ amountMinor: v.number(), currency });

/** See shared/kinds.ts for what these mean. */
export const kind = v.union(
  v.literal("exact"),
  v.literal("any_one"),
  v.literal("similar"),
  v.literal("surprise"),
  v.literal("experience"),
  v.literal("contribution"),
);
export const publicKind = v.union(
  v.literal("exact"),
  v.literal("similar"),
  v.literal("surprise"),
  v.literal("experience"),
  v.literal("contribution"),
);
export const terms = v.array(
  v.object({
    name: v.union(
      v.literal("must"),
      v.literal("likes"),
      v.literal("avoid"),
      v.literal("where"),
      v.literal("when"),
    ),
    text: v.string(),
  }),
);

/** One shop that sells an option. */
export const offer = v.object({
  id: v.string(),
  /** Already checked, and without tracking. */
  url: v.string(),
  /** Null if the option's own price applies here too. */
  price: v.union(price, v.null()),
});
