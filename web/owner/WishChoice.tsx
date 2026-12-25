import type { Selection } from "../../shared/selection.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { amountOf, kindText, priceSummary } from "../ui/words.ts";
import { Choice } from "./FormParts.tsx";
import type { OwnWish } from "./ListPage.tsx";

/** Selecting an option also selects its shop links, which can then be left out one by one. */
export const withShops = ({ id, offers }: OwnWish["options"][number]) => [
  id,
  ...offers.map((offer) => offer.id),
];

type Props = {
  wish: OwnWish;
  selection: Selection;
  invalid: boolean;
  onSelect: (ids: string[], chosen: boolean) => void;
};

/** One idea to tick, or one box for each of its options if there are several. */
export function WishChoice({ wish, selection, invalid, onSelect }: Props) {
  const isAlone = wish.options.length === 1;
  const boxes = wish.options.map((option) => {
    const { id, label, offers } = option;
    const isSelected = selection.includes(id);
    const amount = priceSummary(wish.kind, [option]);
    const details = [kindText(wish.kind), label, amount].filter(Boolean).join(" · ");
    return (
      <div key={id}>
        <Choice
          type="checkbox"
          isFlat
          title={isAlone ? wish.title : label}
          hint={(isAlone ? details : amount) || undefined}
          checked={isSelected}
          invalid={invalid}
          onChange={() => onSelect(withShops(option), !isSelected)}
        />
        {isSelected && offers.length > 0 && (
          <fieldset className="pr-3 pb-1.5 pl-11">
            <legend className="float-left mr-5 flex min-h-11 items-center text-muted">
              {wish.kind === "experience" ? m.websites_to_show() : m.shops_to_show()}
            </legend>
            <div className="flex flex-wrap gap-x-5">
              {offers.map((offer) => {
                const price = offers.length > 1 && (offer.price ?? option.price);
                return (
                  <label key={offer.id} className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-accent"
                      checked={selection.includes(offer.id)}
                      onChange={() => onSelect([offer.id], !selection.includes(offer.id))}
                    />
                    <span className="min-w-0 font-medium wrap-anywhere">
                      {shopHost(offer.url)}
                      {price && ` · ${amountOf(price)}`}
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
      <legend className="float-left px-3 pt-3 font-extrabold">{wish.title}</legend>
      <div className="clear-both pl-3">{boxes}</div>
    </fieldset>
  );
}
