import type { ComponentProps, MouseEvent } from "react";
import type { OfferView } from "../../shared/contracts.ts";
import type { Kind } from "../../shared/kinds.ts";
import type { Price } from "../../shared/money.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { amountOf, seenText } from "./words.ts";

/** A line under a link says that it leads away from here. */
const LEAVING =
  "font-semibold underline decoration-accent/40 decoration-2 underline-offset-4 hover:decoration-accent";

/** Leaves for a shop in a new tab. The shop is not told where its visitor came from. */
export function ShopLink({ children, ...props }: ComponentProps<"a">) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...props}>
      <span>
        {/* The arrow stands in room that belongs to the last word, so it never starts a line. */}
        <span className="pr-5">{children}</span>
        <Icon name="out" className="mb-0.5 -ml-4 inline size-4" />
        <span className="sr-only"> {m.new_tab()}</span>
      </span>
    </a>
  );
}

type Props = {
  offers: OfferView[];
  /** What it costs in every shop that has no price of its own. */
  price?: Price | null;
  /** Experiences have websites rather than shops. */
  kind?: Kind;
  className?: string;
  /** Called before the shop opens, and may prevent it. */
  onVisit?: ((offer: OfferView, event: MouseEvent) => void) | undefined;
};

/** Where an option is sold. Each link says which shop it leads to before anyone presses it. */
export function Shops({ offers, price: usual = null, kind, className = "", onVisit }: Props) {
  if (offers.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-x-4 ${className}`}>
      {offers.map((offer) => {
        // With a single shop, its price is the price.
        const price = offers.length > 1 && (offer.price ?? usual);
        return (
          <li key={offer.id}>
            <div className="flex flex-wrap items-center">
              <ShopLink
                href={offer.url}
                // Longer than what is visible, because a bare address says little out of context.
                aria-label={`${nameOf(offer, kind)} ${m.new_tab()}`}
                className={buttonStyle("quiet", `-ml-2 text-left wrap-break-word ${LEAVING}`)}
                onClick={(event) => onVisit?.(offer, event)}
              >
                {shopHost(offer.url)}
              </ShopLink>
              {price && <span className="py-1.5 text-muted">{amountOf(price)}</span>}
            </div>
            {/* Close to its own shop, so that nobody takes it for the date of the next one. */}
            {price && offer.seenAt && (
              <p className="-mt-1.5 pb-1.5 text-sm text-muted">{seenText(offer.seenAt)}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function nameOf({ url }: OfferView, kind: Kind | undefined): string {
  const host = shopHost(url);
  return kind === "experience" ? m.view_website({ website: host }) : m.view_shop({ shop: host });
}
