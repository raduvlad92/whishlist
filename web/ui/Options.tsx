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
  action?: ((option: OptionView, look: "primary" | "soft") => ReactNode) | undefined;
  /** Called before a shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/** The options of an idea, as people with a link see them. The card shows the price of a single one. */
export function Options({ kind, options, action, onVisit }: Props) {
  const shops = ({ offers }: OptionView, className: string) => (
    <Shops kind={kind} offers={offers} onVisit={onVisit} className={className} />
  );
  const [only] = options;
  if (only && options.length === 1) {
    // An idea can be just its title. Without a button, there is nothing left to show then.
    if (!action && !only.label && only.offers.length === 0) return null;
    return (
      <>
        {only.label && <p className="mt-2 font-medium wrap-anywhere">{only.label}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          {action?.(only, "primary")}
          {shops(only, "")}
        </div>
      </>
    );
  }
  return (
    <ul className="mt-4 -mb-2 divide-y divide-line border-t border-line">
      {options.map((option) => (
        <li key={option.id} className="flex flex-wrap items-center gap-x-4 py-2.5">
          <div className="min-w-28 flex-1">
            {option.label && <p className="font-bold wrap-anywhere">{option.label}</p>}
            {option.price && <p className="text-muted">{priceText(kind, option.price)}</p>}
          </div>
          {action?.(option, "soft")}
          {shops(option, "basis-full")}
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
  return priced ? <p className="mt-1 text-sm text-muted">{m.price_source()}</p> : null;
}
