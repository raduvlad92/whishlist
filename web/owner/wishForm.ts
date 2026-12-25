import { amountText, type Currency, parseAmount, type Price } from "../../shared/money.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { readTags } from "../../shared/tags.ts";
import { LIMITS, type WishInput, wishInput } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import type { OwnWish } from "./ListPage.tsx";
import type { Copied } from "./privateIdea.ts";

type Row = {
  /** Identifies the row on screen, also before it has been saved. */
  key: string;
  id: string | null;
  amount: string;
};
export type OfferRow = Row & { url: string };
export type OptionRow = Row & { label: string; offers: OfferRow[] };

export type WishFields = {
  kind: OwnWish["kind"];
  title: string;
  note: string;
  mostWanted: boolean;
  /** With commas between them. */
  tags: string;
  currency: Currency;
  options: OptionRow[];
};

const emptyRow = (): Row => ({ key: crypto.randomUUID(), id: null, amount: "" });
export const emptyOffer = (): OfferRow => ({ ...emptyRow(), url: "" });
export const emptyOption = (): OptionRow => ({ ...emptyRow(), label: "", offers: [] });

const savedRow = ({ id, price }: { id: string; price: Price | null }): Row => ({
  key: id,
  id,
  amount: price ? amountText(price) : "",
});

export function fieldsOf(wish: OwnWish | null, listCurrency: Currency): WishFields {
  if (!wish) {
    return {
      kind: "exact",
      title: "",
      note: "",
      mostWanted: false,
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
    tags: wish.tags.join(", "),
    currency: prices.find((price) => price !== null)?.currency ?? listCurrency,
    options: wish.options.map((option) => ({
      ...savedRow(option),
      label: option.label,
      offers: option.offers.map((offer) => ({ ...savedRow(offer), url: offer.url })),
    })),
  };
}

/** A new idea that starts with what was taken from a private one. */
export function fieldsFrom({ title, details, url, price }: Copied, listCurrency: Currency): WishFields {
  const option = {
    ...emptyOption(),
    label: details,
    amount: price ? amountText(price) : "",
    offers: url ? [{ ...emptyOffer(), url }] : [],
  };
  return { ...fieldsOf(null, price?.currency ?? listCurrency), title, options: [option] };
}

/** Switching types keeps everything typed so far. "Any one of these" needs a second row. */
export function withKind(fields: WishFields, kind: WishFields["kind"]): WishFields {
  const tooFew = kind === "any_one" && fields.options.length < 2;
  return { ...fields, kind, options: tooFew ? [...fields.options, emptyOption()] : fields.options };
}

/** Only the first row counts for "Exactly this". The rest stays in case they switch back. */
export const rowsOf = ({ kind, options }: WishFields) =>
  kind === "exact" ? options.slice(0, 1) : options;

type Problem = string | undefined;
export type OptionErrors = {
  label: Problem;
  amount: Problem;
  offers: Record<string, { url: Problem; amount: Problem }>;
};
export type WishErrors = {
  title: Problem;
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
    tags: tagsProblem(tags),
    options: Object.fromEntries(
      rows.map(({ key, label, amount, offers }) => [
        key,
        {
          label: kind === "any_one" && !label.trim() ? m.option_label_missing() : undefined,
          amount: amountProblem(amount),
          offers: Object.fromEntries(
            offers.map((offer, index) => [
              offer.key,
              {
                url: linkProblem(offer.url, offers.slice(0, index)),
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
    label,
    price: priceOf(amount),
    offers: offers.map((offer) => ({ id: offer.id, url: offer.url, price: priceOf(offer.amount) })),
  }));
  return { wish: wishInput.parse({ kind, title, note, mostWanted, tags, options }), errors };
}

/** A row that was added and left alone does not count. */
const isFilled = ({ url, amount }: OfferRow) => Boolean(url.trim() || amount.trim());

export const amountProblem = (amount: string): Problem =>
  amount.trim() && parseAmount(amount) === null ? m.amount_unclear() : undefined;

export function linkProblem(url: string, earlier: OfferRow[]): Problem {
  if (!url.trim()) return m.shop_link_missing();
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

const hasProblem = ({ title, tags, options }: WishErrors) =>
  title !== undefined ||
  tags !== undefined ||
  Object.values(options).some(
    ({ label, amount, offers }) =>
      label || amount || Object.values(offers).some((offer) => offer.url || offer.amount),
  );
