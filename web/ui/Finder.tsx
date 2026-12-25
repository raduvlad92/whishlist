import { type ReactNode, useRef } from "react";
import { currenciesOf, type Idea, matches, type Sort, sorted } from "../../shared/browse.ts";
import { type Currency, parseAmount } from "../../shared/money.ts";
import { tagKey, uniqueTags } from "../../shared/tags.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AmountField } from "./AmountField.tsx";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";

/** With this many ideas or fewer, looking is faster than searching. */
const FEW = 5;

/** What is typed and chosen in the finder. */
export type View = {
  text: string;
  sort: Sort;
  tag: string;
  upTo: string;
  /** Null for the most common one. */
  currency: Currency | null;
};
export const wholeList: View = { text: "", sort: "list", tag: "", upTo: "", currency: null };

/** All ideas in the chosen order, and which of them to show. */
export function arrange<T extends Idea>(ideas: T[], view: View) {
  const isUseful = ideas.length > FEW;
  const currencies = currenciesOf(ideas);
  const currency = currencies.find((known) => known === view.currency) ?? currencies[0] ?? null;
  const tags = uniqueTags(ideas.flatMap(({ tags }) => tags ?? []));
  // The last idea with this tag may be gone by now.
  const tag = tags.find((known) => tagKey(known) === tagKey(view.tag)) ?? null;
  const amountMinor = currency && parseAmount(view.upTo);
  const upTo = amountMinor ? { amountMinor, currency } : null;
  const filter = { text: view.text.trim(), tag, upTo };
  const shown = new Set(isUseful ? ideas.filter((idea) => matches(idea, filter)) : ideas);
  return {
    isUseful,
    ideas: isUseful ? sorted(ideas, view.sort, currency) : ideas,
    shown,
    currencies,
    currency,
    tags,
    tag,
    isFiltered: isUseful && Boolean(filter.text || tag || upTo),
  };
}

type Props = {
  view: View;
  arranged: ReturnType<typeof arrange>;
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

const sortNames: Record<Sort, () => string> = {
  list: m.sort_list,
  wanted: m.sort_wanted,
  newest: m.sort_newest,
  price: m.sort_price,
};

export function Finder({ view, arranged, count, isFiltered, sorts, ...props }: Props) {
  const search = useRef<HTMLInputElement>(null);
  const { ideas, currencies, currency, tags, tag } = arranged;
  if (!arranged.isUseful) return null;
  const change = (changed: Partial<View>) => props.onChange({ ...view, ...changed });
  const isUnclear = view.upTo.trim() !== "" && parseAmount(view.upTo) === null;
  return (
    <div role="search" className="mt-6">
      <Field label={m.find_idea()}>
        {(control) => (
          <input
            {...control}
            ref={search}
            type="search"
            value={view.text}
            autoComplete="off"
            onChange={(event) => change({ text: event.target.value })}
          />
        )}
      </Field>
      <details className="group">
        <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 font-semibold text-accent underline underline-offset-4 [&::-webkit-details-marker]:hidden">
          {m.sort_and_filter()}
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="size-5 fill-none stroke-current stroke-2 group-open:rotate-180"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className="mt-1 mb-3 grid items-end gap-4 sm:grid-cols-2">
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
      </details>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <div aria-live="polite" className="flex flex-wrap items-center gap-x-2">
        {isFiltered && (
          <p>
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
