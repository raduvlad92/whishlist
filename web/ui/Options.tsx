import type { MouseEvent, ReactNode } from "react";
import type { OfferView, OptionView } from "../../shared/contracts.ts";
import type { Kind, PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { PriceTag } from "./Labels.tsx";
import { Shops } from "./Shops.tsx";
import { priceSummary } from "./words.ts";

type Props = {
  kind: PublicKind;
  options: OptionView[];
  /** What people who give something can do with each option, if anything. */
  action?: ((option: OptionView, look: "primary" | "choice") => ReactNode) | false | undefined;
  /** Called before a shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/**
 * The options of an idea, as people with a link see them. Prices always start on the left and
 * buttons always end on the right, so that a long list can be read down its two edges. Shop names
 * can't be broken: a button that would cover one goes below it, which is what the basis is for.
 */
export function Options({ kind, options, action, onVisit }: Props) {
  const [only] = options;
  if (only && options.length === 1) {
    const price = priceSummary(kind, [only]);
    const button = action && action(only, "primary");
    // An idea can be just its title. Without a button, there is nothing left to show then.
    if (!button && !price && only.offers.length === 0) return null;
    return (
      <div className="mt-auto flex flex-wrap items-end gap-x-3 gap-y-2 pt-3">
        <div className="min-w-0 flex-1 basis-[min-content]">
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
    <div className="mt-3 -mb-2 border-t border-line">
      {action && options.length > 1 && (
        <p className="pt-2.5 pb-0.5 text-muted">{m.one_is_enough()}</p>
      )}
      <ul className="divide-y divide-line">
        {options.map((option) => {
          const price = priceSummary(kind, [option]);
          return (
            <li key={option.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="min-w-0 flex-1 basis-[min-content]">
                <p className="flex flex-wrap items-baseline gap-x-2.5">
                  {option.label && <span className="font-bold wrap-anywhere">{option.label}</span>}
                  {price && <span className="font-medium">{price}</span>}
                </p>
                <Shops
                  kind={kind}
                  offers={option.offers}
                  price={option.price}
                  onVisit={onVisit}
                  className="flex-col"
                />
              </div>
              {action && <div className="ml-auto">{action(option, "choice")}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Says once for the whole list where its prices come from. */
export function PriceSource({ wishes }: { wishes: { kind: Kind; options: OptionView[] }[] }) {
  const priced = wishes.some(
    ({ kind, options }) =>
      kind !== "contribution" &&
      options.some(({ price, offers }) => price || offers.some((offer) => offer.price)),
  );
  return priced ? <p className="text-sm text-muted">{m.price_source()}</p> : null;
}
