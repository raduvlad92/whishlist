import { type Excess, offerExcess, optionExcess } from "./caps.ts";
import { type Kind, publicKind, type Term } from "./kinds.ts";
import type { Price } from "./money.ts";
import type { Selection } from "./selection.ts";

/**
 * What a change to an idea means for the links that show it. Nobody agreed to a different gift, so
 * the organiser says which links show it. Notes, prices, tags and the order just change.
 */

type Idea<Id> = {
  kind: Kind;
  title: string;
  terms: Term[];
  options: {
    id: Id;
    label: string;
    price: Price | null;
    offers: { id: Id; url: string; price: Price | null }[];
  }[];
};
export type SavedIdea = Idea<string>;
/** As the form sends it. What is new has no ID yet. */
export type EditedIdea = Idea<string | null>;

/** Whether an edit changes what people with a link agree to. Anything their link hides is no news. */
export function isMaterial(saved: SavedIdea, edited: EditedIdea, selection: Selection): boolean {
  const shown = saved.options.filter(({ id }) => selection.includes(id));
  if (shown.length === 0) return false;
  if (publicKind(saved.kind) !== publicKind(edited.kind)) return true;
  if (saved.title !== edited.title || asText(saved.terms) !== asText(edited.terms)) return true;
  return shown.some((option) => {
    // Something that is gone takes nothing else to agree to.
    const now = edited.options.find(({ id }) => id === option.id);
    if (!now) return false;
    const hasNewBudget = edited.kind === "surprise" && !isSamePrice(option.price, now.price);
    const offers = option.offers.filter(({ id }) => selection.includes(id));
    return (
      option.label !== now.label ||
      hasNewBudget ||
      offers.some(({ id, url }) => now.offers.some((offer) => offer.id === id && offer.url !== url))
    );
  });
}

const asText = (terms: Term[]) => JSON.stringify(terms.map(({ name, text }) => [name, text]));

export const isSamePrice = (a: Price | null, b: Price | null) =>
  a?.amountMinor === b?.amountMinor && a?.currency === b?.currency;

/** Something new, by its place in the edited idea: a whole option, or one shop of an old option. */
export type Addition = { option: number; offer: number | null };

/** Everything new that a link could show. A new shop is only of interest where its option is. */
export function additionsFor(
  saved: SavedIdea,
  edited: EditedIdea,
  selection: Selection,
): Addition[] {
  return edited.options.flatMap(({ id, offers }, option): Addition[] => {
    const old = saved.options.find((other) => other.id === id);
    if (!old) return [{ option, offer: null }];
    if (!selection.includes(old.id)) return [];
    return offers.flatMap((offer, index) =>
      old.offers.some((other) => other.id === offer.id) ? [] : [{ option, offer: index }],
    );
  });
}

/** Why a link with this cap can't show something new, if it can't. */
export function additionExcess(
  { kind, options }: EditedIdea,
  { option: index, offer }: Addition,
  cap: Price | null,
): Excess | null {
  const option = options[index]!;
  return offer === null
    ? optionExcess(kind, option, cap)
    : offerExcess(option, option.offers[offer]!, cap);
}

/** The organiser's answer for one link: whether it still shows the idea, and what else it shows. */
export type LinkAnswer = { shareId: string; shown: boolean; added: Addition[] };
