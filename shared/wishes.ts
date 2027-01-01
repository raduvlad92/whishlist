import { z } from "zod";
import { type Kind, TERM_NAMES, TERMS } from "./kinds.ts";
import { CURRENCIES } from "./money.ts";
import { parseShopLink } from "./shopLink.ts";
import { uniqueTags } from "./tags.ts";
import { THEMES } from "./themes.ts";

/** What an organiser may enter. Forms check it for quick feedback, and Convex checks it again. */

/** Pilot limits per organiser, from PRD section 9.5. */
export const LIMITS = {
  profiles: 10,
  /** Open at the same time. */
  lists: 25,
  /** Including closed and archived ones. */
  allLists: 200,
  wishesPerList: 200,
  optionsPerWish: 10,
  offersPerOption: 5,
  linksPerList: 10,
  greetingLength: 500,
  /** Of each thing that matters about an idea, see shared/kinds.ts. */
  termLength: 500,
  tagsPerWish: 10,
  tagLength: 30,
  /** How many people can get the same idea. With more than that, there is no need to count. */
  copies: 20,
  /** Of all people together, including what was bought or dismissed. */
  privateIdeas: 500,
  /** Pasted at once. More than that waits for the next round. */
  rowsPerBatch: 30,
  /** Not finished yet. */
  batchesPerList: 10,
  /** Pages of shops that we look at for one organiser, whether they paste links or fill in a form. */
  lookupsPerDay: 100,
};

/** What an organiser can run out of. */
export type Limit =
  | "profiles"
  | "lists"
  | "allLists"
  | "wishesPerList"
  | "optionsPerWish"
  | "offersPerOption"
  | "linksPerList"
  | "privateIdeas"
  | "batchesPerList";

/** How many more fit, or null while there is so much room that nobody has to think about it. */
export function roomLeft(limit: Limit, used: number): number | null {
  const left = Math.max(0, LIMITS[limit] - used);
  return left <= Math.max(2, LIMITS[limit] / 20) ? left : null;
}

const line = (max: number) => z.string().trim().min(1).max(max);
const optionalLine = z.string().trim().max(120);

export const amountInput = z.int().positive();
const priceInput = z.strictObject({
  amountMinor: amountInput,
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
  /** When we saw this price on the shop's page. Nobody else can say so, and no API takes it. */
  seenAt: z.number().optional(),
});

const optionInput = z.strictObject({
  /** Null for an option that does not exist yet. */
  id: z.string().nullable(),
  /** What sets this option apart. May be empty when it is the only one. */
  label: optionalLine,
  price: priceInput.nullable(),
  offers: z
    .array(offerInput)
    .max(LIMITS.offersPerOption)
    .refine((offers) => new Set(offers.map(({ url }) => url)).size === offers.length),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((text) => text || null)
    .nullable();

const note = optionalText(1_000);

/** The organiser's own way to find ideas again. Nobody else sees them. */
const tags = z
  .array(line(LIMITS.tagLength).refine((tag) => !tag.includes(",")))
  .max(LIMITS.tagsPerWish)
  .refine((all) => uniqueTags(all).length === all.length);

/** How many people can get it, each one of their own. */
const copies = z.union([z.int().min(1).max(LIMITS.copies), z.literal("any")]).default(1);
/** One of several things is enough, and everybody chips in for the same one. */
const onlyOne = { copies: z.literal(1).default(1) };

const wishFields = {
  copies,
  title: line(120),
  note,
  /** Everyone who sees the idea sees this too. */
  mostWanted: z.boolean(),
  tags,
};

/** Each at most once, and in the usual order, so that equal ideas are also stored alike. */
const termsOf = (kind: Kind) =>
  z
    .array(z.strictObject({ name: z.enum(TERM_NAMES), text: line(LIMITS.termLength) }))
    .refine((terms) => {
      const names = terms.map(({ name }) => name);
      return names.join() === TERMS[kind].filter((name) => names.includes(name)).join();
    });

/** The only option of an idea whose title and terms already say everything. */
const unnamed = optionInput.extend({ label: z.literal("") });
const withoutShops = unnamed.extend({ offers: z.array(offerInput).length(0) });

export const wishInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("exact"),
    ...wishFields,
    terms: termsOf("exact"),
    options: z.array(optionInput).length(1),
  }),
  z.strictObject({
    kind: z.literal("similar"),
    ...wishFields,
    // Without them, nobody could tell what is similar enough.
    terms: termsOf("similar").min(1),
    options: z.array(unnamed).length(1),
  }),
  z.strictObject({
    kind: z.literal("surprise"),
    ...wishFields,
    terms: termsOf("surprise"),
    // A shop would say what to get, and that is up to the guest.
    options: z.array(withoutShops).length(1),
  }),
  z.strictObject({
    kind: z.literal("experience"),
    ...wishFields,
    terms: termsOf("experience"),
    options: z.array(unnamed).length(1),
  }),
  z.strictObject({
    kind: z.literal("contribution"),
    ...wishFields,
    ...onlyOne,
    terms: termsOf("contribution"),
    // The price is the target that everyone reaches together, so it cannot be left open.
    options: z.array(withoutShops.extend({ price: priceInput })).length(1),
  }),
  z.strictObject({
    kind: z.literal("any_one"),
    ...wishFields,
    ...onlyOne,
    terms: termsOf("any_one"),
    options: z
      .array(optionInput.extend({ label: line(120) }))
      .min(2)
      .max(LIMITS.optionsPerWish),
  }),
]);
export type WishInput = z.output<typeof wishInput>;

/** A nickname is enough. We never ask for a child's full name. */
const profileName = line(60);

export const listInput = z.strictObject({
  title: line(120),
  profileName,
  currency: z.enum(CURRENCIES),
  /** A calendar date without a time, because a birthday is a day and not a moment. */
  occasionDate: z.iso.date().nullable(),
  theme: z.enum(THEMES),
});
export type ListInput = z.output<typeof listInput>;

/** Ideas typed on the start page, one per line. */
export const firstWishes = z.array(line(120)).max(30);

/** Room for thousands of links. More than this is not a list any more. */
export const pastedText = z.string().max(100_000);

const optionalShopLink = z.union([z.string().trim().length(0), shopLink]);

/** A pasted row after the organiser corrected it. The name and the link may both still be missing. */
export const pastedRow = z.strictObject({
  title: optionalLine,
  url: optionalShopLink,
  price: priceInput.nullable(),
  /** Missing if it stays as it is. */
  note: note.optional(),
});

/** Something to remember for a person. Only the organiser ever sees it, so nothing here is public. */
export const privateIdeaInput = z
  .strictObject({
    profileName,
    title: optionalLine,
    /** Such as a size. */
    details: optionalLine,
    price: priceInput.nullable(),
    url: optionalShopLink,
    note,
    date: z.iso.date().nullable(),
    tags,
  })
  // Any of these is enough to remember it by.
  .refine(({ title, url, note }) => Boolean(title || url || note));
export type PrivateIdeaInput = z.output<typeof privateIdeaInput>;

/** The organiser's own name for a link, which nobody else sees. */
export const linkLabel = line(60);

/** Above the ideas, for everyone who opens the link. */
export const linkGreeting = optionalText(LIMITS.greetingLength);

/** Null if the link works until it is turned off. */
export const linkExpiry = (now: number) => z.int().min(now + 1).nullable();

/** The highest price on a link, or null if everything may be on it. */
export const linkCap = priceInput.nullable();

/** Why an organiser's change was refused. Never says anything about reservations. */
export type Refusal =
  | "not_found"
  | "invalid"
  | "conflict"
  /** The target of a contribution that has been shared. It has its own page, see TargetPage. */
  | "target_locked"
  | "other_currency"
  /** A link shows the idea by now, and nobody said whether it should also show the change. */
  | "links_changed"
  /** They deleted their account, and their sign-in is still there. */
  | "account_deleted"
  /** The picture was uploaded too long ago, and was never saved with an idea. */
  | "picture_gone"
  /** Switched off for a while, see shared/pauses.ts. The last one is about new accounts. */
  | "paused"
  | "links_paused"
  | "full";
export type RefusalData = { code: Refusal } | { code: "limit"; limit: Limit };
