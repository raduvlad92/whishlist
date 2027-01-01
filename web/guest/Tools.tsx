import { type ReactNode, useRef, useState } from "react";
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
  /** Whether what others already have is out of the way. */
  onlyFree: boolean;
  /** How many ideas are on the page now. */
  count: number;
  /** Something fits what was typed, and only the filters keep it away. */
  isHiddenByFilters: boolean;
  onChange: (view: View) => void;
  /** Ends the filter that is beside the heading. */
  onShowCovered: () => void;
};

const forGivers: Sort[] = ["list", "wanted", "price"];
const forRecipient: Sort[] = ["list", "wanted"];

/**
 * Finding a gift on a long list. On a phone it all fits into one line, because the gifts are what
 * people came for: searching is only a symbol there until someone needs it.
 */
export function Tools({ view, arranged, isGiver, onlyFree, count, ...props }: Props) {
  const search = useRef<HTMLInputElement>(null);
  /** Stays open from then on. Closing would move everything below, maybe under a finger. */
  const [isSearching, setIsSearching] = useState(false);
  if (!arranged.isUseful) return null;
  const { ideas, budgets, currency, upTo, hasUnpriced } = arranged;
  const change = (changed: Partial<View>) => props.onChange({ ...view, ...changed });
  const isFiltered = arranged.isFiltered || onlyFree;
  const showAll = (text: string) => {
    change({ text, tag: "", upTo: "" });
    props.onShowCovered();
    // The button that was pressed is gone now.
    search.current?.focus();
  };
  const sorts = (isGiver ? forGivers : forRecipient).filter((sort) => sort !== "price" || currency);
  const isChosen = (budget: Price) => budget.amountMinor === upTo?.amountMinor;
  return (
    <div role="search" className="mt-3 sm:mt-4">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-x-2 sm:gap-y-3">
        <div
          className={`flex gap-2 sm:basis-full ${isSearching ? "basis-full" : "max-sm:contents"}`}
        >
          <SearchField
            ref={search}
            value={view.text}
            className={isSearching ? "" : "max-sm:w-11 max-sm:flex-none"}
            inputClassName={isSearching ? "" : "max-sm:cursor-pointer max-sm:pr-0 max-sm:pl-10"}
            onFocus={() => setIsSearching(true)}
            onChange={(text) => change({ text })}
          />
          <SortPicker sorts={sorts} value={view.sort} onChange={(sort) => change({ sort })} />
        </div>
        {isGiver && budgets.length > 0 && (
          <>
            <p aria-hidden className="font-bold max-sm:ml-1">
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
      </div>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <div aria-live="polite" className="mt-2 flex flex-wrap items-center gap-x-1 empty:mt-0 sm:mt-3">
        {isFiltered && (
          <p className="font-medium">
            {count > 0
              ? m.showing({ count, total: ideas.length })
              : props.isHiddenByFilters
                ? m.hidden_by_filters()
                : m.nothing_matches()}
          </p>
        )}
        {isFiltered && (
          <Button look="quiet" onClick={() => showAll(props.isHiddenByFilters ? view.text : "")}>
            {props.isHiddenByFilters ? m.show_hidden() : m.show_all()}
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

export function Toggle({ label, isOn, onChange, children }: ToggleProps) {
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

type SortProps = { sorts: Sort[]; value: Sort; onChange: (sort: Sort) => void };

/** On a phone only a symbol, because the choices open over the whole screen there anyway. */
function SortPicker({ sorts, value, onChange }: SortProps) {
  return (
    <div className="relative shrink-0 rounded-md border-2 border-edge bg-surface text-accent hover:border-accent">
      <Icon
        name="sort"
        className="pointer-events-none absolute top-1/2 left-2.5 size-6 -translate-y-1/2"
      />
      <select
        aria-label={m.sort_by()}
        value={value}
        onChange={(event) => onChange(event.target.value as Sort)}
        className="h-full min-h-11 w-11 cursor-pointer appearance-none rounded-md bg-transparent font-bold text-transparent sm:w-auto sm:pr-3 sm:pl-10 sm:text-accent"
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
