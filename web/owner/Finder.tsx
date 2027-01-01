import { type ReactNode, useRef, useState } from "react";
import type { Sort } from "../../shared/browse.ts";
import { type Currency, parseAmount } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AmountField } from "../ui/AmountField.tsx";
import { type Arranged, sortNames, type View } from "../ui/arrange.ts";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { SearchField } from "../ui/SearchField.tsx";

type Props = {
  view: View;
  arranged: Arranged;
  /** How many ideas are on the page now. */
  count: number;
  isFiltered: boolean;
  sorts: Sort[];
  onChange: (view: View) => void;
  /** Ends every filter. The order stays. */
  onShowAll: () => void;
  /** More filters. */
  children?: ReactNode;
};

/** Finding an idea among many, for organisers. Guests have fewer questions, see web/guest/Tools.tsx. */
export function Finder({ view, arranged, count, isFiltered, sorts, ...props }: Props) {
  const search = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const { ideas, currencies, currency, tags, tag } = arranged;
  if (!arranged.isUseful) return null;
  const change = (changed: Partial<View>) => props.onChange({ ...view, ...changed });
  const isUnclear = view.upTo.trim() !== "" && parseAmount(view.upTo) === null;
  return (
    <div role="search" className="mt-4 grid gap-3">
      <div className="flex items-center gap-2">
        <SearchField ref={search} value={view.text} onChange={(text) => change({ text })} />
        <Button look="quiet" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          <Icon name="sliders" />
          <span className="max-sm:sr-only">{m.sort_and_filter()}</span>
        </Button>
      </div>
      {isOpen && (
        <div className="grid items-start gap-4 rounded-md bg-surface p-4 shadow-sheet sm:grid-cols-2">
          <Field label={m.sort_by()}>
            {(control) => (
              <select
                {...control}
                value={view.sort}
                onChange={(event) => change({ sort: event.target.value as Sort })}
              >
                {sorts
                  .filter((sort) => sort !== "price" || currency)
                  .map((sort) => (
                    <option key={sort} value={sort}>
                      {sortNames[sort]()}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          {tags.length > 0 && (
            <Field label={m.tag()}>
              {(control) => (
                <select
                  {...control}
                  value={tag ?? ""}
                  onChange={(event) => change({ tag: event.target.value })}
                >
                  <option value="">{m.any_tag()}</option>
                  {tags
                    .sort((a, b) => a.localeCompare(b, getLocale()))
                    .map((known) => (
                      <option key={known}>{known}</option>
                    ))}
                </select>
              )}
            </Field>
          )}
          {currency && (
            <AmountField
              label={m.highest_price({ currency })}
              hint={m.highest_price_hint()}
              error={isUnclear ? m.amount_unclear() : undefined}
              value={view.upTo}
              onChange={(upTo) => change({ upTo })}
            />
          )}
          {currency && currencies.length > 1 && (
            <Field label={m.currency()}>
              {(control) => (
                <select
                  {...control}
                  value={currency}
                  onChange={(event) => change({ currency: event.target.value as Currency })}
                >
                  {currencies.map((known) => (
                    <option key={known}>{known}</option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {props.children}
        </div>
      )}
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <div aria-live="polite" className="flex flex-wrap items-center gap-x-2">
        {isFiltered && (
          <p className="font-medium">
            {count > 0 ? m.showing({ count, total: ideas.length }) : m.nothing_matches()}
          </p>
        )}
        {isFiltered && (
          <Button
            look="quiet"
            onClick={() => {
              props.onShowAll();
              // This button is gone now.
              search.current?.focus();
            }}
          >
            {m.show_all()}
          </Button>
        )}
      </div>
    </div>
  );
}
