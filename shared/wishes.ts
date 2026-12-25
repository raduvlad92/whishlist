import { z } from "zod";
import { CURRENCIES } from "./money.ts";
import { parseShopLink } from "./shopLink.ts";
import { uniqueTags } from "./tags.ts";

/** What an organiser may enter. Forms check it for quick feedback, and Convex checks it again. */

/** Pilot limits per organiser, from PRD section 9.5. */
export const LIMITS = {
  profiles: 10,
  lists: 25,
  wishesPerList: 200,
  optionsPerWish: 10,
  offersPerOption: 5,
  linksPerList: 10,
  tagsPerWish: 10,
  tagLength: 30,
  /** Pasted at once. More than that waits for the next round. */
  rowsPerBatch: 30,
  /** Not finished yet. */
  batchesPerList: 10,
};

const line = (max: number) => z.string().trim().min(1).max(max);

const priceInput = z.strictObject({
  amountMinor: z.int().positive(),
  currency: z.enum(CURRENCIES),
});

const shopLink = z.string().transform((text, ctx) => {
  const link = parseShopLink(text);
  if (link) return link;
  ctx.addIssue("Not a link to a shop");
  return z.NEVER;
});

/** One shop that sells an option. */
const offerInput = z.strictObject({
  /** Null for an offer that does not exist yet. */
  id: z.string().nullable(),
  url: shopLink,
  /** Null if the option's own price applies here too. */
  price: priceInput.nullable(),
});

const optionInput = z.strictObject({
  /** Null for an option that does not exist yet. */
  id: z.string().nullable(),
  /** What sets this option apart. May be empty when it is the only one. */
  label: z.string().trim().max(120),
  price: priceInput.nullable(),
  offers: z
    .array(offerInput)
    .max(LIMITS.offersPerOption)
    .refine((offers) => new Set(offers.map(({ url }) => url)).size === offers.length),
});

const wishFields = {
  title: line(120),
  note: z
    .string()
    .trim()
    .max(1_000)
    .transform((note) => note || null)
    .nullable(),
  /** Everyone who sees the idea sees this too. */
  mostWanted: z.boolean(),
  /** The organiser's own way to find ideas again. Nobody else sees them. */
  tags: z
    .array(line(LIMITS.tagLength).refine((tag) => !tag.includes(",")))
    .max(LIMITS.tagsPerWish)
    .refine((tags) => uniqueTags(tags).length === tags.length),
};

export const wishInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("exact"),
    ...wishFields,
    options: z.array(optionInput).length(1),
  }),
  z.strictObject({
    kind: z.literal("any_one"),
    ...wishFields,
    options: z
      .array(optionInput.extend({ label: line(120) }))
      .min(2)
      .max(LIMITS.optionsPerWish),
  }),
]);
export type WishInput = z.output<typeof wishInput>;

export const listInput = z.strictObject({
  title: line(120),
  /** A nickname is enough. We never ask for a child's full name. */
  profileName: line(60),
  currency: z.enum(CURRENCIES),
  /** A calendar date without a time, because a birthday is a day and not a moment. */
  occasionDate: z.iso.date().nullable(),
});
export type ListInput = z.output<typeof listInput>;

/** Ideas typed on the start page, one per line. */
export const firstWishes = z.array(line(120)).max(30);

/** Room for thousands of links. More than this is not a list any more. */
export const pastedText = z.string().max(100_000);

/** A pasted row after the organiser corrected it. The name and the link may both still be missing. */
export const pastedRow = z.strictObject({
  title: z.string().trim().max(120),
  url: z.union([z.string().trim().length(0), shopLink]),
  price: priceInput.nullable(),
});

/** The organiser's own name for a link, which nobody else sees. */
export const linkLabel = line(60);

/** Why an organiser's change was refused. Never says anything about reservations. */
export type Refusal =
  | "not_found"
  | "invalid"
  | "conflict"
  | "limit"
  | "kind_locked"
  | "other_currency";
