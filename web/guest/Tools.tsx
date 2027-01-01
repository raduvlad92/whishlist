import { type ReactNode, type Ref, useRef } from "react";
import type { Sort } from "../../shared/browse.ts";
import { amountText, type Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { type Arranged, sortNames, type View } from "../ui/arrange.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { regionalLocale } from "../ui/language.ts";
import { SearchField } from "../ui/SearchField.tsx";
import { amountOf } from "../ui/words.ts";

type Props = {
  view: View;
  arranged: Arranged;
  /** For people who can choose a gift. The person it is all for never sees amounts here. */
  isGiver: boolean;
  search: Ref<HTMLInputElement>;
  /** On a phone, the field takes the place of a button once somebody needs it. */
  isFieldHidden: boolean;
  /** Something fits what was typed, and only the price keeps it away. */
  isHiddenByPrice: boolean;
  onChange: (view: View) => void;
};

const forGivers: Sort[] = ["list", "wanted", "price"];
const forRecipient: Sort[] = ["list", "wanted"];

/**
 * Finding a gift on a long list. On a phone it all fits into one line, because the gifts are what
 * people came for.
 */
export function Tools({ view, arranged, isGiver, search, isFieldHidden, ...props }: Props) {
  const { isHiddenByPrice } = props;
  const picker = useRef<HTMLSelectElement>(null);
  if (!arranged.isUseful) return null;
  const { ideas, shown, budgets, currency, upTo, isFiltered, hasUnpriced } = arranged;
  const change = (changed: Partial<View>) => props.onChange({ ...view, ...changed });
  const showAll = (text: string) => {
    change({ text, tag: "", upTo: "" });
    // The button that was pressed is gone now. The field would bring up the keyboard of a phone.
    picker.current?.focus();
  };
  const sorts = (isGiver ? forGivers : forRecipient).filter((sort) => sort !== "price" || currency);
  const hasPrices = isGiver && budgets.length > 0;
  const isChosen = (budget: Price) => budget.amountMinor === upTo?.amountMinor;
  return (
    <div role="search" className="mt-3 sm:mt-4">
      <div className="flex flex-wrap items-center gap-1 min-[24rem]:gap-1.5 sm:gap-x-2 sm:gap-y-3">
        <SearchField
          ref={search}
          value={view.text}
          className={hasPrices ? `basis-full ${isFieldHidden ? "max-sm:hidden" : ""}` : ""}
          onChange={(text) => change({ text })}
        />
        {hasPrices && (
          <>
            <p aria-hidden className="font-bold">
              {m.up_to_label()}
            </p>
            {budgets.map((budget) => (
              <Toggle
                key={budget.amountMinor}
                label={m.up_to({ amount: amountOf(budget) })}
                isOn={isChosen(budget)}
                onChange={(isOn) =>
                  change({ upTo: isOn ? amountText(budget, regionalLocale()) : "" })
                }
              >
                {amountOf(budget)}
              </Toggle>
            ))}
          </>
        )}
        {/* Measures the room that the prices leave, which depends on the language and currency. */}
        <div
          className={`ml-auto flex justify-end ${hasPrices ? "max-sm:@container max-sm:grow max-sm:basis-12" : ""}`}
        >
          <SortPicker
            ref={picker}
            sorts={sorts}
            value={view.sort}
            onChange={(sort) => change({ sort })}
          />
        </div>
      </div>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <div aria-live="polite" className="mt-2 flex flex-wrap items-center gap-x-1 empty:mt-0 sm:mt-3">
        {isFiltered && (
          <p className="font-medium">
            {shown.size > 0
              ? m.showing({ count: shown.size, total: ideas.length })
              : isHiddenByPrice
                ? m.hidden_by_filters()
                : m.nothing_matches()}
          </p>
        )}
        {isFiltered && (
          <Button look="quiet" onClick={() => showAll(isHiddenByPrice ? view.text : "")}>
            {isHiddenByPrice ? m.show_hidden() : m.show_all()}
          </Button>
        )}
        {upTo && hasUnpriced && <p className="w-full text-muted">{m.unpriced_hidden()}</p>}
      </div>
    </div>
  );
}

type ToggleProps = {
  /** Longer than what is visible, if that says too little out of context. */
  label?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  children: ReactNode;
};

function Toggle({ label, isOn, onChange, children }: ToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isOn}
      className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-edge bg-surface px-3 font-bold max-sm:px-2 hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
      onClick={() => onChange(!isOn)}
    >
      {children}
      {isOn && <Icon name="close" className="-mr-1 size-4" />}
    </button>
  );
}

type SortProps = {
  ref: Ref<HTMLSelectElement>;
  sorts: Sort[];
  value: Sort;
  onChange: (sort: Sort) => void;
};

/**
 * On a phone it doesn't say what is chosen, because the choices open over the whole screen there.
 * It says what it does if there is room for the word.
 */
function SortPicker({ ref, sorts, value, onChange }: SortProps) {
  return (
    <div className="relative flex h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-md border-2 border-edge bg-surface px-2.5 font-bold text-accent hover:border-accent max-sm:has-focus-visible:outline-3 max-sm:has-focus-visible:outline-offset-2 max-sm:has-focus-visible:outline-accent sm:px-0">
      <Icon name="sort" className="pointer-events-none size-6 sm:absolute sm:left-2.5" />
      <span aria-hidden className="max-[24rem]:hidden sm:hidden @max-[8.5rem]:hidden">
        {m.sort()}
      </span>
      <select
        ref={ref}
        aria-label={m.sort_by()}
        value={value}
        onChange={(event) => onChange(event.target.value as Sort)}
        className="h-full cursor-pointer appearance-none rounded-md bg-transparent max-sm:absolute max-sm:inset-0 max-sm:w-full max-sm:opacity-0 sm:pr-3 sm:pl-10"
      >
        {sorts.map((sort) => (
          <option key={sort} value={sort} className="bg-surface text-ink">
            {sortNames[sort]()}
          </option>
        ))}
      </select>
    </div>
  );
}
