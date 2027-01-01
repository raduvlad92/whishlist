import { type Excess, offerExcess, optionExcess } from "../../shared/caps.ts";
import type { Price } from "../../shared/money.ts";
import type { Selection } from "../../shared/selection.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { Choice } from "../ui/Choice.tsx";
import { amountOf, kindText, priceSummary } from "../ui/words.ts";
import type { OwnWish } from "./ListPage.tsx";
import { Thumb } from "./Thumb.tsx";

/** Selecting an option also selects its shop links, which can then be left out one by one. */
export const withShops = ({ id, offers }: OwnWish["options"][number]) => [
  id,
  ...offers.map((offer) => offer.id),
];

type Props = {
  wish: OwnWish;
  selection: Selection;
  /** The highest price that the link shows. */
  cap: Price | null;
  /** Some idea on the list has one, so that they all leave room for it. */
  hasPictures: boolean;
  invalid: boolean;
  onSelect: (ids: string[], chosen: boolean) => void;
};

/** What to say about something that a link leaves out. */
export const excessText = (excess: Excess, { currency }: Price) => {
  if (excess === "over") return m.excess_over();
  return excess === "unpriced" ? m.excess_unpriced() : m.excess_currency({ currency });
};

/**
 * One idea to tick, or one box for each of its options if there are several. What the highest price
 * leaves out looks unticked whatever was ticked before, because the link won't show it.
 */
export function WishChoice({ wish, selection, cap, hasPictures, invalid, onSelect }: Props) {
  const isAlone = wish.options.length === 1;
  const boxes = wish.options.map((option) => {
    const { id, label, offers } = option;
    const excess = optionExcess(wish.kind, option, cap);
    const isSelected = selection.includes(id) && !excess;
    const isUnusual = cap && wish.kind === "contribution" && !isSelected;
    const amount = priceSummary(wish.kind, [option]);
    const reason = excess ? excessText(excess, cap!) : isUnusual && m.excess_contribution();
    const own = isAlone ? [kindText(wish.kind), label] : [];
    const hint = [...own, reason].filter(Boolean).join(" · ");
    return (
      <div key={id}>
        <Choice
          type="checkbox"
          isFlat
          title={isAlone ? wish.title : label}
          hint={hint || undefined}
          picture={isAlone && hasPictures && <Thumb idea={wish} className="size-10 self-center sm:size-12" />}
          aside={amount}
          checked={isSelected}
          disabled={excess !== null}
          invalid={invalid}
          onChange={() => onSelect(withShops(option), !isSelected)}
        />
        {isSelected && offers.length > 0 && (
          <fieldset className={`pr-3 pb-1.5 pl-11 ${isAlone && hasPictures ? "sm:pl-26" : ""}`}>
            <legend className="text-muted sm:float-left sm:mr-5 sm:flex sm:min-h-11 sm:items-center">
              {wish.kind === "experience" ? m.websites_to_show() : m.shops_to_show()}
            </legend>
            <div className="flex flex-wrap gap-x-5">
              {offers.map((offer) => {
                const price = offers.length > 1 && (offer.price ?? option.price);
                const tooMuch = offerExcess(option, offer, cap);
                return (
                  <label
                    key={offer.id}
                    className={`flex min-h-11 items-center gap-2 ${tooMuch ? "text-muted" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-accent"
                      checked={selection.includes(offer.id) && !tooMuch}
                      disabled={tooMuch !== null}
                      onChange={() => onSelect([offer.id], !selection.includes(offer.id))}
                    />
                    <span className="min-w-0 font-medium wrap-anywhere">
                      {shopHost(offer.url)}
                      {price && ` · ${amountOf(price)}`}
                      {tooMuch && ` · ${excessText(tooMuch, cap!)}`}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    );
  });
  if (isAlone) return boxes[0];
  return (
    <fieldset>
      <legend className="float-left flex w-full items-center gap-3 px-3 pt-3 pb-1 font-extrabold">
        {hasPictures && <Thumb idea={wish} className="ml-8 size-10 sm:size-12" />}
        <span className="min-w-0 long-words">{wish.title}</span>
      </legend>
      <div className={`clear-both pb-1 ${hasPictures ? "pl-8 sm:pl-23" : "pl-3"}`}>{boxes}</div>
    </fieldset>
  );
}
