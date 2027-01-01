import type { Copies } from "../../shared/commitments.ts";
import { isSamePrice } from "../../shared/edits.ts";
import { type Kind, type TermName, TERMS } from "../../shared/kinds.ts";
import { amountText, type Currency, parseAmount, type Price } from "../../shared/money.ts";
import { isPasted, readPaste, titleFromLink } from "../../shared/paste.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { readTags } from "../../shared/tags.ts";
import { LIMITS, type WishInput, wishInput } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { regionalLocale } from "../ui/language.ts";
import type { OwnWish } from "./ListPage.tsx";
import type { Copied } from "./privateIdea.ts";
import type { PictureDraft } from "./usePicture.ts";

type Row = {
  /** Identifies the row on screen, also before it has been saved. */
  key: string;
  id: string | null;
  amount: string;
};
export type OfferRow = Row & {
  url: string;
  /** The price that the shop's page showed, if there is one. It stays when the row says something else. */
  seen?: { at: number; url: string; price: Price | null } | undefined;
};
export type OptionRow = Row & { label: string; offers: OfferRow[] };

export type WishFields = {
  kind: Kind;
  title: string;
  note: string;
  mostWanted: boolean;
  /** How many people can get one each. */
  copies: Copies;
  /** Also those that do not apply to the current type, in case they switch back. */
  terms: Record<TermName, string>;
  /** With commas between them. */
  tags: string;
  currency: Currency;
  options: OptionRow[];
};

const noTerms = { must: "", likes: "", avoid: "", where: "", when: "" };

const emptyRow = (): Row => ({ key: crypto.randomUUID(), id: null, amount: "" });
export const emptyOffer = (): OfferRow => ({ ...emptyRow(), url: "" });
/** With a place for a shop from the start. As long as it stays empty, it does not count. */
export const emptyOption = (): OptionRow => ({ ...emptyRow(), label: "", offers: [emptyOffer()] });

const savedRow = ({ id, price }: { id: string; price: Price | null }): Row => ({
  key: id,
  id,
  amount: price ? amountText(price, regionalLocale()) : "",
});

export function fieldsOf(wish: OwnWish | null, listCurrency: Currency): WishFields {
  if (!wish) {
    return {
      kind: "exact",
      title: "",
      note: "",
      mostWanted: false,
      copies: 1,
      terms: noTerms,
      tags: "",
      currency: listCurrency,
      options: [emptyOption()],
    };
  }
  // One currency for the whole idea, because that is all the form offers.
  const prices = wish.options.flatMap(({ price, offers }) => [
    price,
    ...offers.map((offer) => offer.price),
  ]);
  return {
    kind: wish.kind,
    title: wish.title,
    note: wish.note ?? "",
    mostWanted: wish.mostWanted,
    copies: wish.copies,
    terms: {
      ...noTerms,
      ...Object.fromEntries(wish.terms.map(({ name, text }) => [name, text])),
    },
    tags: wish.tags.join(", "),
    currency: prices.find((price) => price !== null)?.currency ?? listCurrency,
    options: wish.options.map((option) => {
      const offers = option.offers.map((offer): OfferRow => {
        const { url, price, seenAt: at } = offer;
        const seen = at === undefined ? undefined : { at, url, price: price ?? option.price };
        return { ...savedRow(offer), url, seen };
      });
      const shops = offers.length > 0 ? offers : [emptyOffer()];
      return { ...savedRow(option), label: option.label, offers: shops };
    }),
  };
}

/** What the page of an idea keeps until it is saved. */
export type Draft = PictureDraft & {
  fields: WishFields;
  /** What it was based on. */
  revision: number;
  /** The links that were told to show it, or not to. All others do what they did before. */
  links?: Record<string, boolean> | undefined;
};
export const draftOf = (wish: OwnWish) => `idea ${wish.id}`;

/** A new idea that starts with what was taken from a private one. */
export function fieldsFrom({ title, details, url, price }: Copied, listCurrency: Currency): WishFields {
  const option = {
    ...emptyOption(),
    label: details,
    amount: price ? amountText(price, regionalLocale()) : "",
    offers: [{ ...emptyOffer(), url: url ?? "" }],
  };
  return { ...fieldsOf(null, price?.currency ?? listCurrency), title, options: [option] };
}

/** What a shop's page says about its product. */
export type FromShop = { title: string; about: string | null; price: Price | null };

/**
 * Puts what a shop's page says where nothing was typed yet. If it is one of several things, its
 * name goes to its own row, because the title is about all of them.
 */
export function withProduct(
  fields: WishFields,
  offerKey: string,
  link: string,
  { title, about, price }: FromShop,
  now: number,
): WishFields {
  const option = fields.options.find(({ offers }) => offers.some(({ key }) => key === offerKey));
  const offer = option?.offers.find(({ key }) => key === offerKey);
  // It was changed or removed in the meantime.
  if (!option || !offer || parseShopLink(offer.url) !== link) return fields;

  const isOneOfSeveral = fields.kind === "any_one";
  const hasAmounts = fields.options.some((row) => [row, ...row.offers].some(({ amount }) => amount));
  // There is one currency for the whole idea, and the amounts that are there already are in it.
  const currency = price && !hasAmounts ? price.currency : fields.currency;
  const shown = price?.currency === currency ? price : null;
  const amount = shown ? amountText(shown, regionalLocale()) : "";
  const isOther = option.amount.trim() && parseAmount(option.amount) !== shown?.amountMinor;
  const filled = {
    ...offer,
    amount: offer.amount || (isOther ? amount : ""),
    seen: { at: now, url: link, price },
  };
  const options = fields.options.map((row) =>
    row === option
      ? {
          ...row,
          label: row.label || (isOneOfSeveral ? title : ""),
          amount: row.amount || amount,
          offers: row.offers.map((other) => (other === offer ? filled : other)),
        }
      : row,
  );
  return {
    ...fields,
    title: fields.title || (isOneOfSeveral ? "" : title),
    note: fields.note || (isOneOfSeveral ? "" : (about ?? "")),
    currency,
    options,
  };
}

/** Puts a link where the first shop is. */
export function withLink(fields: WishFields, url: string): WishFields {
  if (!url) return fields;
  const [first, ...others] = fields.options;
  const [offer, ...shops] = first!.offers;
  return { ...fields, options: [{ ...first!, offers: [{ ...offer!, url }, ...shops] }, ...others] };
}

/** The link that someone pasted where the name belongs, if there is a better place for it. */
export function linkIn({ kind, title, options }: WishFields, text: string): string | null {
  const isFree = kind !== "any_one" && !hasNoShops(kind) && !options[0]!.offers[0]!.url.trim();
  if (!isFree || !isPasted(text, title)) return null;
  // With words around it, it is a name that happens to have a link in it.
  const link = /\s/.test(text.trim()) ? undefined : readPaste(text)[0]?.url;
  return link ? parseShopLink(link) : null;
}

/** What each option costs, as far as the form says so already. */
export const pricedOptions = (fields: WishFields) => {
  const priceOf = (amount: string): Price | null => {
    const amountMinor = parseAmount(amount);
    return amountMinor === null ? null : { amountMinor, currency: fields.currency };
  };
  return rowsOf(fields).map(({ key, amount, offers }) => ({
    id: key,
    price: priceOf(amount),
    offers: offers.filter(isFilled).map((offer) => ({ price: priceOf(offer.amount) })),
  }));
};

/** What a shop's page would have said, as far as the link gives it away. */
export function withTitleFrom(fields: WishFields, offerKey: string, link: string): WishFields {
  const title = titleFromLink(link);
  const option = fields.options.find(({ offers }) => offers.some(({ key }) => key === offerKey));
  if (!title || !option) return fields;
  if (fields.kind !== "any_one") return fields.title ? fields : { ...fields, title };
  if (option.label) return fields;
  const named = { ...option, label: title };
  return { ...fields, options: fields.options.map((row) => (row === option ? named : row)) };
}

/** Switching types keeps everything typed so far. "Any one of these" needs a second row. */
export function withKind(fields: WishFields, kind: Kind): WishFields {
  const tooFew = kind === "any_one" && fields.options.length < 2;
  const options = tooFew ? [...fields.options, emptyOption()] : fields.options;
  // A size that was a detail of one specific thing is now what matters about anything like it.
  const must = fields.terms.must || (kind === "similar" ? options[0]!.label : "");
  return { ...fields, kind, options, terms: { ...fields.terms, must } };
}

/** Whether several people can get one each. Otherwise, one of several things is for one person. */
export const canRepeat = (kind: Kind) => kind !== "any_one" && kind !== "contribution";

/** Whether an idea of this type leaves open what to buy, or is not about buying at all. */
export const hasNoShops = (kind: Kind) => kind === "surprise" || kind === "contribution";

/**
 * The rows that count for the current type. Only "Any one of these" has several, and some types
 * have no shops. The rest stays in the form in case they switch back.
 */
export function rowsOf({ kind, options }: WishFields): OptionRow[] {
  if (kind === "any_one") return options;
  const first = options[0]!;
  return [hasNoShops(kind) ? { ...first, offers: [] } : first];
}

/** Whether an option of this type has a name or details of its own. */
export const isLabelled = (kind: Kind) => kind === "exact" || kind === "any_one";

type Problem = string | undefined;
export type OptionErrors = {
  label: Problem;
  amount: Problem;
  offers: Record<string, { url: Problem; amount: Problem }>;
};
export type WishErrors = {
  title: Problem;
  /** Only for what has to be filled in. */
  must: Problem;
  options: Record<string, OptionErrors>;
  tags: Problem;
};

/** What the form says, ready to save, or what still has to be fixed. */
export function readFields(fields: WishFields): { wish: WishInput | null; errors: WishErrors } {
  const { kind, title, note, mostWanted, currency } = fields;
  const tags = readTags(fields.tags);
  const rows = rowsOf(fields).map((row) => ({ ...row, offers: row.offers.filter(isFilled) }));
  const errors: WishErrors = {
    title: title.trim() ? undefined : m.idea_title_missing(),
    must: kind === "similar" && !fields.terms.must.trim() ? m.term_must_missing() : undefined,
    tags: tagsProblem(tags),
    options: Object.fromEntries(
      rows.map(({ key, label, amount, offers }) => [
        key,
        {
          label: kind === "any_one" && !label.trim() ? m.option_label_missing() : undefined,
          amount:
            kind === "contribution" && !amount.trim() ? m.target_missing() : amountProblem(amount),
          offers: Object.fromEntries(
            offers.map((offer, index) => [
              offer.key,
              {
                url: linkProblem(offer.url, offers.slice(0, index), kind),
                amount: amountProblem(offer.amount),
              },
            ]),
          ),
        },
      ]),
    ),
  };
  if (hasProblem(errors)) return { wish: null, errors };

  const priceOf = (amount: string): Price | null => {
    const amountMinor = parseAmount(amount);
    return amountMinor === null ? null : { amountMinor, currency };
  };
  const options = rows.map(({ id, label, amount, offers }) => ({
    id,
    label: isLabelled(kind) ? label : "",
    price: priceOf(amount),
    offers: offers.map((offer) => ({ id: offer.id, url: offer.url, price: priceOf(offer.amount) })),
  }));
  const terms = TERMS[kind]
    .map((name) => ({ name, text: fields.terms[name] }))
    .filter(({ text }) => text.trim());
  const copies = canRepeat(kind) ? fields.copies : 1;
  const wish = { kind, title, note, mostWanted, copies, terms, tags, options };
  return { wish: wishInput.parse(wish), errors };
}

/** When the shop showed the price in this row. The rule is the one in `convex/lib/wishes.ts`. */
export function seenAt(
  { url, amount, seen }: OfferRow,
  usualAmount: string,
  currency: Currency,
): number | undefined {
  const amountMinor = parseAmount(amount.trim() ? amount : usualAmount);
  const price = amountMinor === null ? null : { amountMinor, currency };
  const isAsSeen = seen && parseShopLink(url) === seen.url && isSamePrice(price, seen.price);
  return isAsSeen ? seen.at : undefined;
}

/** A row that was added and left alone does not count. */
const isFilled = ({ url, amount }: OfferRow) => Boolean(url.trim() || amount.trim());

export const amountProblem = (amount: string): Problem =>
  amount.trim() && parseAmount(amount) === null ? m.amount_unclear() : undefined;

export function linkProblem(url: string, earlier: OfferRow[], kind: Kind = "exact"): Problem {
  if (!url.trim()) return kind === "experience" ? m.website_missing() : m.shop_link_missing();
  const link = parseShopLink(url);
  if (!link) return m.shop_link_unclear();
  const repeated = earlier.some((offer) => parseShopLink(offer.url) === link);
  return repeated ? m.shop_link_repeated() : undefined;
}

export function tagsProblem(tags: string[]): Problem {
  if (tags.length > LIMITS.tagsPerWish) return m.too_many_tags({ count: LIMITS.tagsPerWish });
  const long = tags.some((tag) => tag.length > LIMITS.tagLength);
  return long ? m.tag_too_long({ count: LIMITS.tagLength }) : undefined;
}

const hasProblem = ({ title, must, tags, options }: WishErrors) =>
  title !== undefined ||
  must !== undefined ||
  tags !== undefined ||
  Object.values(options).some(
    ({ label, amount, offers }) =>
      label || amount || Object.values(offers).some((offer) => offer.url || offer.amount),
  );

/** Why an idea has another name here than on the page where they pressed it. */
export const shownAs = (
  title: string | null,
  saved: { title: string } | null,
  typed: { title: string },
): string | undefined =>
  title && saved && title !== saved.title && typed.title === saved.title
    ? m.shown_as({ title })
    : undefined;
