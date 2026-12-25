import { type ReactNode, useRef, useState } from "react";
import {
  budgetsFor,
  currenciesOf,
  type Idea,
  matches,
  type Sort,
  sorted,
} from "../../shared/browse.ts";
import {
  amountText,
  type Currency,
  parseAmount,
  type Price,
} from "../../shared/money.ts";
import { tagKey, uniqueTags } from "../../shared/tags.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AmountField } from "./AmountField.tsx";
import { Button } from "./Button.tsx";
import { Field, inputStyle } from "./Field.tsx";
import { Icon } from "./Icon.tsx";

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
    budgets: isUseful ? budgetsFor(ideas, currency) : [],
    upTo,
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
  /** For people who are about to spend something. */
  hasBudgets?: boolean;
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

export function Finder({ view, arranged, count, isFiltered, sorts, hasBudgets = false, ...props }: Props) {
  const search = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const { ideas, currencies, currency, tags, tag } = arranged;
  if (!arranged.isUseful) return null;
  const change = (changed: Partial<View>) => props.onChange({ ...view, ...changed });
  const isUnclear = view.upTo.trim() !== "" && parseAmount(view.upTo) === null;
  return (
    <div role="search" className="mt-4 grid gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <label className="relative min-w-0 flex-1 basis-44">
        <span className="sr-only">{m.find_idea()}</span>
        <Icon
          name="search"
          className="pointer-events-none absolute top-1/2 left-3 size-6 -translate-y-1/2 text-muted"
        />
        <input
          ref={search}
          type="search"
          placeholder={m.find_idea()}
          value={view.text}
          autoComplete="off"
          className={`${inputStyle} pl-11`}
          onChange={(event) => change({ text: event.target.value })}
        />
      </label>
        <Button look="quiet" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          <Icon name="sliders" />
          {m.sort_and_filter()}
        </Button>
      </div>
      {hasBudgets && (
        <Budgets
          budgets={arranged.budgets}
          chosen={arranged.upTo}
          onChoose={(budget) => change({ upTo: budget ? amountText(budget, getLocale()) : "" })}
        />
      )}
      {isOpen && (
        <div className="grid items-end gap-4 rounded-md bg-surface p-4 shadow-sheet sm:grid-cols-2">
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

type BudgetsProps = {
  budgets: Price[];
  chosen: Price | null;
  onChoose: (budget: Price | null) => void;
};

/** The question most guests start with, answered with one tap. */
function Budgets({ budgets, chosen, onChoose }: BudgetsProps) {
  if (budgets.length === 0) return null;
  const isChosen = (budget: Price | null) => budget?.amountMinor === chosen?.amountMinor;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p aria-hidden className="mr-1 font-bold">
        {m.up_to_label()}
      </p>
      {[...budgets, null].map((budget) => (
        <button
          key={budget?.amountMinor ?? "any"}
          type="button"
          aria-label={budget ? m.up_to({ amount: wholePrice(budget) }) : undefined}
          aria-pressed={isChosen(budget)}
          className="min-h-11 rounded-md border-2 border-line bg-surface px-3 font-bold hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
          onClick={() => onChoose(budget)}
        >
          {budget ? wholePrice(budget) : m.any_price()}
        </button>
      ))}
    </div>
  );
}

/** Without the cents, which are always zero here. */
const wholePrice = (price: Price) =>
  new Intl.NumberFormat(getLocale(), {
    style: "currency",
    currency: price.currency,
    maximumFractionDigits: 0,
  }).format(price.amountMinor / 100);
