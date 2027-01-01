import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api.js";
import { amountText, type Currency, parseAmount, type Price } from "../../shared/money.ts";
import { titleFromLink } from "../../shared/paste.ts";
import type { Picture } from "../../shared/pictures.ts";
import { parseShopLink, shopHost } from "../../shared/shopLink.ts";
import { readTags } from "../../shared/tags.ts";
import { type PrivateIdeaInput, privateIdeaInput } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { regionalLocale } from "../ui/language.ts";
import { amountProblem, type FromShop, linkProblem, tagsProblem } from "./wishForm.ts";

export type PrivateIdea = FunctionReturnType<typeof api.owner.privateIdeas.mine>["ideas"][number];
type Content = Pick<PrivateIdea, "title" | "url" | "note">;

const HEADING_LENGTH = 80;

/** What to call an idea that may be only a link or only a note, and what its note says besides. */
export function named({ title, url, note }: Content): { name: string; text: string | null } {
  if (title) return { name: title, text: note };
  if (url) return { name: titleFromLink(url) || shopHost(url), text: note };
  const [first = "", ...rest] = (note ?? "").split("\n");
  if (first.length > HEADING_LENGTH) {
    return { name: `${first.slice(0, HEADING_LENGTH).trimEnd()}…`, text: note };
  }
  return { name: first, text: rest.join("\n").trim() || null };
}

/** Everything about a private idea that may ever be copied. The rest has no place in here. */
export type Copied = {
  title: string;
  details: string;
  url: string;
  price: Price | null;
  picture: Picture | null;
};

/** Unlike `named`, this never makes a name out of the note, because the note stays private. */
export const copyable = ({ title, details, url, price, picture }: PrivateIdea): Copied => ({
  title: title || titleFromLink(url),
  details,
  url,
  price,
  picture,
});

export type PrivateFields = {
  profileName: string;
  title: string;
  details: string;
  amount: string;
  currency: Currency;
  url: string;
  note: string;
  date: string;
  /** With commas between them. */
  tags: string;
};

export const privateFieldsOf = (idea: PrivateIdea | null, currency: Currency): PrivateFields => ({
  profileName: idea?.profileName ?? "",
  title: idea?.title ?? "",
  details: idea?.details ?? "",
  amount: idea?.price ? amountText(idea.price, regionalLocale()) : "",
  currency: idea?.price?.currency ?? currency,
  url: idea?.url ?? "",
  note: idea?.note ?? "",
  date: idea?.date ?? "",
  tags: idea?.tags.join(", ") ?? "",
});

/** Puts what a shop's page says where nothing was typed yet, unless the link is another by now. */
export function privateWithProduct(
  fields: PrivateFields,
  link: string,
  { title, about, price }: FromShop,
): PrivateFields {
  if (parseShopLink(fields.url) !== link) return fields;
  const isPriced = fields.amount !== "" || !price;
  return {
    ...fields,
    title: fields.title || title,
    note: fields.note || (about ?? ""),
    ...(!isPriced && { amount: amountText(price, regionalLocale()), currency: price.currency }),
  };
}

type Errors = Partial<Record<"profileName" | "title" | "url" | "amount" | "tags", string>>;

/** What the form says, ready to save, or what still has to be fixed. */
export function readPrivateFields(fields: PrivateFields) {
  const { profileName, title, details, amount, currency, url, note, date } = fields;
  const tags = readTags(fields.tags);
  const errors: Errors = {
    profileName: profileName.trim() ? undefined : m.profile_name_missing(),
    title: title.trim() || url.trim() || note.trim() ? undefined : m.nothing_to_save(),
    url: url.trim() ? linkProblem(url, []) : undefined,
    amount: amountProblem(amount),
    tags: tagsProblem(tags),
  };
  if (Object.values(errors).some(Boolean)) return { idea: null, errors };
  const amountMinor = parseAmount(amount);
  const price = amountMinor === null ? null : { amountMinor, currency };
  const input: PrivateIdeaInput = { profileName, title, details, price, url, note, date: date || null, tags };
  return { idea: privateIdeaInput.parse(input), errors };
}
