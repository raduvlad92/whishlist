import { useRef } from "react";
import { flushSync } from "react-dom";
import type { Currency } from "../../shared/money.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import {
  emptyOffer,
  emptyOption,
  type OfferRow,
  type OptionErrors,
  type OptionRow,
  rowsOf,
  type WishErrors,
  type WishFields,
} from "./wishForm.ts";

type Props = {
  fields: WishFields;
  errors: WishErrors | null;
  onChange: (changed: Pick<WishFields, "options">) => void;
};

/** What exactly the idea is, or everything that would do. */
export function OptionEditor({ fields, errors, onChange }: Props) {
  const rows = rowsOf(fields);
  const list = useRows(rows, (options) => onChange({ options }));
  const editor = (row: OptionRow, label: string, hint?: string) => (
    <OptionFields
      row={row}
      label={label}
      hint={hint}
      currency={fields.currency}
      errors={errors?.options[row.key]}
      onChange={(changed) =>
        // All rows, not only the visible ones: the rest stays in case they switch back.
        onChange({ options: withChange(fields.options, row.key, changed) })
      }
    />
  );

  if (fields.kind === "exact") return editor(rows[0]!, m.details(), m.details_hint());
  return (
    <>
      {rows.map((row, index) => {
        const name = m.option_number({ number: index + 1 });
        return (
          <div
            key={row.key}
            role="group"
            aria-label={name}
            className="rounded-2xl border border-line bg-surface p-4"
          >
            {editor(row, name)}
            {rows.length > 2 && (
              <Button
                look="quiet"
                className="mt-2 -ml-2"
                onClick={() => list.remove(row.key)}
              >
                {m.remove_option({ number: index + 1 })}
              </Button>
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
  row: OptionRow;
  label: string;
  hint?: string | undefined;
  currency: Currency;
  errors: OptionErrors | undefined;
  onChange: (changed: Partial<OptionRow>) => void;
};

function OptionFields({ row, label, hint, currency, errors, onChange }: OptionFieldsProps) {
  const shops = useRows(row.offers, (offers) => onChange({ offers }));
  return (
    <div>
      <div className={columns}>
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
        <AmountField
          label={m.price_in({ currency })}
          // A hint beside a hint, so that both inputs start at the same height.
          hint={hint && m.price_hint()}
          error={errors?.amount}
          value={row.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </div>
      {row.offers.map((offer, index) => (
        <OfferFields
          key={offer.key}
          row={offer}
          number={index + 1}
          currency={currency}
          errors={errors?.offers[offer.key]}
          onChange={(changed) => onChange({ offers: withChange(row.offers, offer.key, changed) })}
          onRemove={() => shops.remove(offer.key)}
        />
      ))}
      {row.offers.length < LIMITS.offersPerOption && (
        <Button
          ref={shops.adder}
          look="quiet"
          className="mt-2 -ml-2"
          onClick={() => onChange({ offers: [...row.offers, emptyOffer()] })}
        >
          {m.add_shop()}
        </Button>
      )}
    </div>
  );
}

const columns = "grid gap-4 sm:grid-cols-[1fr_9rem]";

type OfferFieldsProps = {
  row: OfferRow;
  number: number;
  currency: Currency;
  errors: OptionErrors["offers"][string] | undefined;
  onChange: (changed: Partial<OfferRow>) => void;
  onRemove: () => void;
};

function OfferFields({ row, number, currency, errors, onChange, onRemove }: OfferFieldsProps) {
  return (
    <div className="mt-4 border-l-2 border-line pl-4">
      <div className={columns}>
        <Field label={m.shop_link({ number })} hint={m.shop_link_hint()} error={errors?.url}>
          {(control) => (
            <input
              {...control}
              // Only a row that was just added is still empty when it appears.
              autoFocus={!row.url}
              type="url"
              value={row.url}
              autoComplete="off"
              onChange={(event) => onChange({ url: event.target.value })}
            />
          )}
        </Field>
        <AmountField
          label={m.shop_price({ currency })}
          hint={m.shop_price_hint()}
          error={errors?.amount}
          value={row.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </div>
      <Button look="quiet" className="-ml-2" onClick={onRemove}>
        {m.remove_shop({ number })}
      </Button>
    </div>
  );
}

type AmountFieldProps = {
  label: string;
  hint: string | undefined;
  error: string | undefined;
  value: string;
  onChange: (value: string) => void;
};

function AmountField({ value, onChange, ...field }: AmountFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <input
          {...control}
          value={value}
          inputMode="decimal"
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
