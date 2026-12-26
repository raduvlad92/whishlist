import { type Idea, pricesOf } from "../../shared/browse.ts";
import type { Kind, PublicKind, TermName } from "../../shared/kinds.ts";
import { formatPrice, type Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import type { IconName } from "./Icon.tsx";
import { regionalLocale } from "./language.ts";

/** The words that depend on the type of an idea. */

/** Null for one specific thing, which needs no explanation. */
export function kindText(kind: Kind): string | null {
  switch (kind) {
    case "exact":
      return null;
    case "any_one":
      return m.any_one();
    case "similar":
      return m.similar();
    case "surprise":
      return m.surprise();
    case "experience":
      return m.experience();
    case "contribution":
      return m.contribution();
  }
}

export const kindIcon: Record<Kind, IconName> = {
  exact: "check",
  any_one: "several",
  similar: "similar",
  surprise: "dice",
  experience: "ticket",
  contribution: "coins",
};

export function termText(name: TermName): string {
  switch (name) {
    case "must":
      return m.term_must();
    case "likes":
      return m.term_likes();
    case "avoid":
      return m.term_avoid();
    case "where":
      return m.term_where();
    case "when":
      return m.term_when();
  }
}

/** What a guest presses to take an idea on. */
export function chooseText(kind: PublicKind): string {
  switch (kind) {
    case "exact":
      return m.choose();
    case "similar":
      return m.choose_similar();
    case "surprise":
      return m.choose_surprise();
    case "experience":
      return m.choose_experience();
    case "contribution":
      return m.choose_contribution();
  }
}

export const amountOf = (price: Price) => formatPrice(price, regionalLocale());

/** A price that a shop showed says when, because it may be another one by now. */
export const seenText = (moment: number) =>
  m.seen_on({
    date: new Intl.DateTimeFormat(regionalLocale(), { dateStyle: "medium" }).format(moment),
  });

/** With nothing specific to buy, an amount is what the organiser has in mind and not a price. */
export function priceText(kind: Kind, price: Price): string {
  const amount = amountOf(price);
  if (kind === "contribution") return m.target({ amount });
  return kind === "surprise" ? m.budget({ amount }) : amount;
}

/** What an idea costs, at a glance. Null if that would leave something out. */
export function priceSummary(kind: Kind, options: Idea["options"]): string | null {
  const prices = options.flatMap(pricesOf);
  const [first] = prices;
  if (!first || options.some((option) => pricesOf(option).length === 0)) return null;
  if (prices.some(({ currency }) => currency !== first.currency)) return null;
  const amounts = prices.map(({ amountMinor }) => amountMinor);
  const lowest = { ...first, amountMinor: Math.min(...amounts) };
  if (lowest.amountMinor === Math.max(...amounts)) return priceText(kind, lowest);
  return m.price_from({ amount: amountOf(lowest) });
}

/** How large a title can be on a phone. German knows words that fill a whole line. */
export function titleSize(title: string): string {
  const longestWord = Math.max(...title.split(/\s+/).map((word) => word.length));
  if (longestWord > 16 || title.length > 60) return "text-2xl";
  return longestWord > 11 || title.length > 28 ? "text-3xl" : "text-4xl";
}
