import {
  budgetsFor,
  currenciesOf,
  hasPrice,
  type Idea,
  matches,
  type Sort,
  sorted,
} from "../../shared/browse.ts";
import { type Currency, parseAmount } from "../../shared/money.ts";
import { tagKey, uniqueTags } from "../../shared/tags.ts";
import { m } from "../paraglide/messages.js";

/** With this many ideas or fewer, looking is faster than searching. */
const FEW = 8;

/** What is typed and chosen to find an idea. */
export type View = {
  text: string;
  sort: Sort;
  tag: string;
  upTo: string;
  /** Null for the most common one. */
  currency: Currency | null;
};
export const wholeList: View = { text: "", sort: "list", tag: "", upTo: "", currency: null };

export type Arranged = ReturnType<typeof arrange>;

/** All ideas in the chosen order, and which of them to show. */
export function arrange<T extends Idea>(ideas: T[], view: View) {
  const isUseful = ideas.length > FEW;
  const currencies = currenciesOf(ideas);
  const currency = currencies.find((known) => known === view.currency) ?? currencies[0] ?? null;
  const tags = uniqueTags(ideas.flatMap(({ tags }) => tags ?? []));
  // The last idea with this tag may be gone by now.
  const tag = tags.find((known) => tagKey(known) === tagKey(view.tag)) ?? null;
  const amountMinor = isUseful && currency && parseAmount(view.upTo);
  const upTo = amountMinor ? { amountMinor, currency } : null;
  const filter = { text: view.text.trim(), tag, upTo };
  const shown = new Set(isUseful ? ideas.filter((idea) => matches(idea, filter)) : ideas);
  return {
    isUseful,
    ideas: isUseful ? sorted(ideas, view.sort, currency) : ideas,
    shown,
    currencies,
    currency,
    budgets: isUseful ? budgetsFor(ideas, currency) : [],
    upTo,
    /** A limit leaves these out, because nobody knows what they cost. */
    hasUnpriced: currency !== null && ideas.some((idea) => !hasPrice(idea, currency)),
    tags,
    tag,
    isFiltered: isUseful && Boolean(filter.text || tag || upTo),
  };
}

export const sortNames: Record<Sort, () => string> = {
  list: m.sort_list,
  wanted: m.sort_wanted,
  newest: m.sort_newest,
  price: m.sort_price,
};
