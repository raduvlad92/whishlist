import type { ComponentProps, MouseEvent } from "react";
import type { OfferView } from "../../shared/contracts.ts";
import type { Kind } from "../../shared/kinds.ts";
import { formatPrice } from "../../shared/money.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { buttonStyle } from "./Button.tsx";

/** Leaves for a shop in a new tab. The shop is not told where its visitor came from. */
export function ShopLink({ children, ...props }: ComponentProps<"a">) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...props}>
      {children}
      <span className="sr-only"> {m.new_tab()}</span>
    </a>
  );
}

type Props = {
  offers: OfferView[];
  /** Experiences have websites rather than shops. */
  kind?: Kind;
  className?: string;
  /** Called before the shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/** Where an option is sold. Each link says which shop it leads to before anyone presses it. */
export function Shops({ offers, kind, className = "", onVisit }: Props) {
  if (offers.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-x-4 ${className}`}>
      {offers.map((offer) => (
        <li key={offer.id} className="flex flex-wrap items-center">
          <ShopLink
            href={offer.url}
            className={buttonStyle("quiet", "-ml-2 wrap-anywhere")}
            onClick={(event) => onVisit?.(offer, event)}
          >
            {kind === "experience"
              ? m.view_website({ website: shopHost(offer.url) })
              : m.view_shop({ shop: shopHost(offer.url) })}
          </ShopLink>
          {offer.price && (
            <span className="text-muted">{formatPrice(offer.price, getLocale())}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
