import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Kind } from "../../shared/kinds.ts";
import type { Currency } from "../../shared/money.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { amountOf, seenText } from "../ui/words.ts";
import { type RowPage, ShopPage, type useShopPages } from "./useShopPages.tsx";
import {
  emptyOffer,
  emptyOption,
  hasNoShops,
  isLabelled,
  type OfferRow,
  type OptionErrors,
  type OptionRow,
  rowsOf,
  seenAt,
  type WishErrors,
  type WishFields,
} from "./wishForm.ts";

type Props = {
  fields: WishFields;
  errors: WishErrors | null;
  shops: Shops;
  onChange: (changed: Pick<WishFields, "options">) => void;
};
type Shops = Pick<ReturnType<typeof useShopPages>, "rowFor">;

/** What exactly the idea is, or everything that would do. */
export function OptionEditor({ fields, errors, shops, onChange }: Props) {
  const rows = rowsOf(fields);
  const list = useRows(rows, (options) => onChange({ options }));
  // With several options, each one is a box of its own already.
  const isBoxed = isLabelled(fields.kind) && fields.kind !== "exact";
  const editor = (row: OptionRow, label: string | null, hint?: string, remove?: ReactNode) => (
    <OptionFields
      kind={fields.kind}
      row={row}
      label={label}
      hint={hint}
      currency={fields.currency}
      errors={errors?.options[row.key]}
      pages={shops}
      isBoxed={isBoxed}
      onChange={(changed) =>
        // All rows, not only the visible ones: the rest stays in case they switch back.
        onChange({ options: withChange(fields.options, row.key, changed) })
      }
    >
      {remove}
    </OptionFields>
  );

  if (fields.kind === "exact") return editor(rows[0]!, m.details(), m.details_hint());
  if (!isLabelled(fields.kind)) return editor(rows[0]!, null, m.price_hint());
  return (
    <>
      {rows.map((row, index) => {
        const name = m.option_number({ number: index + 1 });
        return (
          <div
            key={row.key}
            role="group"
            aria-label={name}
            className="rounded-md bg-surface p-4 shadow-sheet"
          >
            {editor(
              row,
              name,
              undefined,
              rows.length > 2 && (
                <Button look="plain" onClick={() => list.remove(row.key)}>
                  <Icon name="remove" />
                  {m.remove_option({ number: index + 1 })}
                </Button>
              ),
            )}
          </div>
        );
      })}
      {rows.length < LIMITS.optionsPerWish && (
        <Button
          ref={list.adder}
          look="secondary"
          className="justify-self-start"
          onClick={() => onChange({ options: [...rows, emptyOption()] })}
        >
          <Icon name="plus" />
          {m.add_option()}
        </Button>
      )}
    </>
  );
}

const withChange = <Row extends { key: string }>(rows: Row[], key: string, changed: Partial<Row>) =>
  rows.map((row) => (row.key === key ? { ...row, ...changed } : row));

/** Removing a row also removes the button that has focus, so focus moves to the one for adding. */
function useRows<Row extends { key: string }>(rows: Row[], onChange: (rows: Row[]) => void) {
  const adder = useRef<HTMLButtonElement>(null);
  return {
    adder,
    remove: (key: string) => {
      flushSync(() => onChange(rows.filter((row) => row.key !== key)));
      adder.current?.focus();
    },
  };
}

type OptionFieldsProps = {
  kind: Kind;
  row: OptionRow;
  /** Null if this type has nothing to say about an option. */
  label: string | null;
  hint?: string | undefined;
  currency: Currency;
  errors: OptionErrors | undefined;
  pages: Shops;
  isBoxed: boolean;
  onChange: (changed: Partial<OptionRow>) => void;
  /** For taking the option away. */
  children: ReactNode;
};

function OptionFields(props: OptionFieldsProps) {
  const { kind, row, label, hint, currency, errors, onChange } = props;
  const shops = useRows(row.offers, (offers) => onChange({ offers }));
  return (
    <div>
      <div className={columns}>
        {label !== null && (
          <Field label={label} hint={hint} error={errors?.label}>
            {(control) => (
              <input
                {...control}
                value={row.label}
                maxLength={120}
                autoComplete="off"
                onChange={(event) => onChange({ label: event.target.value })}
              />
            )}
          </Field>
        )}
        <AmountField
          label={amountLabel(kind, currency)}
          // A hint beside a hint, so that both inputs start at the same height.
          hint={hint && (kind === "contribution" ? m.target_hint() : m.price_hint())}
          error={errors?.amount}
          value={row.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </div>
      {row.offers.map((offer, index) => (
        <OfferFields
          key={offer.key}
          kind={kind}
          row={offer}
          number={index + 1}
          currency={currency}
          usualAmount={row.amount}
          errors={errors?.offers[offer.key]}
          page={props.pages.rowFor(offer.key)}
          isInBox={props.isBoxed}
          onChange={(changed) => onChange({ offers: withChange(row.offers, offer.key, changed) })}
          onRemove={() => shops.remove(offer.key)}
        />
      ))}
      <div className="-mx-2 mt-2 -mb-1 flex flex-wrap justify-between empty:hidden">
        {!hasNoShops(kind) && row.offers.length < LIMITS.offersPerOption && (
          <Button
            ref={shops.adder}
            look="quiet"
            onClick={() => onChange({ offers: [...row.offers, emptyOffer()] })}
          >
            <Icon name="plus" className="size-4" />
            {kind === "experience" ? m.add_website() : m.add_shop()}
          </Button>
        )}
        {props.children}
      </div>
    </div>
  );
}

function amountLabel(kind: Kind, currency: Currency): string {
  if (kind === "contribution") return m.target_in({ currency });
  return kind === "surprise" ? m.budget_in({ currency }) : m.price_in({ currency });
}

const columns = "grid gap-4 sm:grid-cols-[1fr_12rem]";

type OfferFieldsProps = {
  kind: Kind;
  row: OfferRow;
  number: number;
  currency: Currency;
  usualAmount: string;
  errors: OptionErrors["offers"][string] | undefined;
  page: RowPage;
  /** A line is enough there to set it apart. */
  isInBox: boolean;
  onChange: (changed: Partial<OfferRow>) => void;
  onRemove: () => void;
};

function OfferFields(props: OfferFieldsProps) {
  const { kind, row, number, currency, errors, page, onChange, onRemove } = props;
  /** What it was when the form opened. Only a new link is looked at without being asked. */
  const [saved] = useState(row.url);
  const isWebsite = kind === "experience";
  // Whoever has saved one already knows how it works.
  const isNew = row.id === null;
  const at = seenAt(row, props.usualAmount, currency);
  const seen = at && row.seen?.price && `${amountOf(row.seen.price)} · ${seenText(at)}`;
  return (
    <div
      className={
        props.isInBox
          ? "mt-5 border-t border-line pt-4"
          : "mt-4 rounded-md bg-surface px-4 pt-3.5 pb-1.5 shadow-sheet"
      }
    >
      <div className={columns}>
        <Field
          label={isWebsite ? m.website_link({ number }) : m.shop_link({ number })}
          hint={isNew ? (isWebsite ? m.website_link_hint() : m.shop_link_hint()) : undefined}
          error={errors?.url}
        >
          {(control) => (
            <input
              {...control}
              // Only a row that was just added is still empty when it appears.
              autoFocus={!row.url}
              type="url"
              value={row.url}
              autoComplete="off"
              onChange={({ target }) => {
                onChange({ url: target.value });
                page.typed(target.value, row.url);
              }}
              onBlur={() => page.left(row.url, saved)}
            />
          )}
        </Field>
        <AmountField
          label={m.shop_price({ currency })}
          hint={isNew ? m.shop_price_hint() : undefined}
          error={errors?.amount}
          placeholder={props.usualAmount && m.as_above()}
          value={row.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </div>
      {seen && <p className="mt-2 text-muted">{seen}</p>}
      <ShopPage url={row.url} row={page}>
        <Button look="plain" onClick={onRemove}>
          <Icon name="remove" />
          {isWebsite ? m.remove_website({ number }) : m.remove_shop({ number })}
        </Button>
      </ShopPage>
    </div>
  );
}
