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
  v.literal("es"),
  v.literal("fr"),
  v.literal("it"),
  v.literal("nl"),
  v.literal("ro"),
);

/** What can be wrong with the records about a wish. See convex/lib/faults.ts. */
export const fault = v.union(v.literal("allocation"), v.literal("exposure"));

/** See shared/reports.ts. */
export const reportReason = v.union(
  v.literal("shop_link"),
  v.literal("content"),
  v.literal("private"),
);

/** What an operator did. See convex/support/desk.ts. */
export const auditAction = v.union(
  v.literal("suspended"),
  v.literal("restored"),
  v.literal("dismissed"),
  v.literal("retried"),
  v.literal("sign_in_removed"),
);

/** What is only kept to be counted, see shared/figures.ts. */
export const happening = v.union(
  v.literal("conflicts"),
  v.literal("recovered"),
  v.literal("reveals"),
  v.literal("linksOff"),
);

/** See `Outcome` and `Comeback` in shared/figures.ts. */
export const outcomeSums = v.object({ shared: v.number(), chosen: v.number() });
export const comebackSums = v.object({ organisers: v.number(), returned: v.number() });

/** How many people can get an idea. "any" is for as many as want to. */
export const copies = v.union(v.number(), v.literal("any"));

export const theme = v.union(v.literal("calm"), v.literal("warm"), v.literal("bright"));

export const price = v.object({ amountMinor: v.number(), currency });

/** Everything that a page needs to show a picture. Missing on whatever is older than pictures. */
export const picture = v.union(
  v.object({ id: v.id("pictures"), width: v.number(), height: v.number() }),
  v.null(),
);

/** An uploaded picture, or null for none. If it is missing, everything stays as it is. */
export const pictureId = v.optional(v.union(v.string(), v.null()));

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
  /** When the shop's page showed the price that applies here. Missing if somebody entered it. */
  seenAt: v.optional(v.number()),
});
