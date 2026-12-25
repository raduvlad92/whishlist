import type { MouseEvent, ReactNode } from "react";
import type { OfferView, OptionView } from "../../shared/contracts.ts";
import type { PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { PriceTag } from "./Labels.tsx";
import { Shops } from "./Shops.tsx";
import { priceSummary } from "./words.ts";

type Props = {
  kind: PublicKind;
  options: OptionView[];
  /** What can be done with each option, if anything. */
  action?: ((option: OptionView, look: "primary" | "choice") => ReactNode) | undefined;
  /** Called before a shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/**
 * The options of an idea, as people with a link see them. Prices always start on the left and
 * buttons always end on the right, so that a long list can be read down its two edges.
 */
export function Options({ kind, options, action, onVisit }: Props) {
  const [only] = options;
  if (only && options.length === 1) {
    const price = priceSummary(kind, [only]);
    const button = action?.(only, "primary");
    // An idea can be just its title. Without a button, there is nothing left to show then.
    if (!button && !price && only.offers.length === 0) return null;
    return (
      <div className="mt-auto flex flex-wrap items-end gap-x-4 gap-y-2 pt-3">
        <div className="flex-1 basis-20">
          {price && <PriceTag>{price}</PriceTag>}
          <Shops
            kind={kind}
            offers={only.offers}
            price={only.price}
            onVisit={onVisit}
            className="-mb-1"
          />
        </div>
        {button && <div className="ml-auto">{button}</div>}
      </div>
    );
  }
  return (
    <ul className="mt-3 -mb-2 divide-y divide-line border-t border-line">
      {options.map((option) => {
        const price = priceSummary(kind, [option]);
        return (
          <li key={option.id} className="flex items-center gap-x-4 py-2">
            <div className="min-w-0 flex-1">
              {option.label && <p className="font-bold wrap-anywhere">{option.label}</p>}
              <div className="flex flex-wrap items-center gap-x-3">
                {price && <p className="font-medium">{price}</p>}
                <Shops kind={kind} offers={option.offers} price={option.price} onVisit={onVisit} />
              </div>
            </div>
            {action?.(option, "choice")}
          </li>
        );
      })}
    </ul>
  );
}

/** Says once for the whole list where its prices come from. */
export function PriceSource({ wishes }: { wishes: { options: OptionView[] }[] }) {
  const priced = wishes.some(({ options }) =>
    options.some(({ price, offers }) => price || offers.some((offer) => offer.price)),
  );
  return priced ? <p className="text-sm text-muted">{m.price_source()}</p> : null;
}
