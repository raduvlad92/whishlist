import type { ReactNode } from "react";
import type { OptionView } from "../../shared/contracts.ts";
import { formatPrice } from "../../shared/money.ts";
import { getLocale } from "../paraglide/runtime.js";

type Props = {
  options: OptionView[];
  /** What can be done with each option, if anything. */
  action?: (option: OptionView) => ReactNode;
};

/** The options of an idea, as people with a link see them. */
export function Options({ options, action }: Props) {
  // An idea can be just its title. Without a button, there is nothing left to show then.
  const shown = action ? options : options.filter(({ label, price }) => label || price);
  if (shown.length === 0) return null;
  return (
    <ul className="mt-4 divide-y divide-line border-t border-line">
      {shown.map((option) => (
        <li key={option.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-32 flex-1">
            {option.label && <p className="font-medium">{option.label}</p>}
            {option.price && <p className="text-muted">{formatPrice(option.price, getLocale())}</p>}
          </div>
          {action?.(option)}
        </li>
      ))}
    </ul>
  );
}
