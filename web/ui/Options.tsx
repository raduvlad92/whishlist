import type { MouseEvent, ReactNode } from "react";
import type { OfferView, OptionView } from "../../shared/contracts.ts";
import type { PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Shops } from "./Shops.tsx";
import { priceText } from "./words.ts";

type Props = {
  kind: PublicKind;
  options: OptionView[];
  /** What can be done with each option, if anything. */
  action?: ((option: OptionView) => ReactNode) | undefined;
  /** Called before a shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/** The options of an idea, as people with a link see them. */
export function Options({ kind, options, action, onVisit }: Props) {
  // An idea can be just its title. Without a button, there is nothing left to show then.
  const shown = options.filter(
    ({ label, price, offers }) => action || label || price || offers.length > 0,
  );
  if (shown.length === 0) return null;
  return (
    <ul className="mt-4 divide-y divide-line border-t border-line">
      {shown.map((option) => (
        <li key={option.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-32 flex-1">
            {option.label && <p className="font-medium">{option.label}</p>}
            {option.price && <p className="text-muted">{priceText(kind, option.price)}</p>}
          </div>
          {action?.(option)}
          <Shops kind={kind} offers={option.offers} onVisit={onVisit} className="basis-full" />
        </li>
      ))}
    </ul>
  );
}

/** Says once for the whole list where its prices come from. */
export function PriceSource({ wishes }: { wishes: { options: OptionView[] }[] }) {
  const priced = wishes.some(({ options }) =>
    options.some(({ price, offers }) => price || offers.some((offer) => offer.price)),
  );
  return priced ? <p className="mt-4 text-sm text-muted">{m.price_source()}</p> : null;
}
