import type { Kind, PublicKind, TermName } from "../../shared/kinds.ts";
import { formatPrice, type Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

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
  }
}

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
  }
}

/** With nothing specific to buy, an amount is what the organiser has in mind and not a price. */
export function priceText(kind: Kind, price: Price): string {
  const amount = formatPrice(price, getLocale());
  return kind === "surprise" ? m.budget({ amount }) : amount;
}
