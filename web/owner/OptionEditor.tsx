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
import { seenText } from "../ui/words.ts";
import { type RowPage, ShopPage, type useShopPages } from "./useShopPages.tsx";
import {
  emptyOffer,
  emptyOption,
  hasNoShops,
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
  /** Keys of rows whose price was just filled in. */
  filled: string[];
  /** Nobody has done this yet, so it says what a link is good for. */
  isNew: boolean;
  /** Whether a shop's page could still say something. */
  isLacking: boolean;
  onChange: (changed: Pick<WishFields, "options">) => void;
};
type Shops = Pick<ReturnType<typeof useShopPages>, "rowFor">;

/** Where to get the idea and for how much, or the same about everything that would do. */
export function OptionEditor({ fields, errors, onChange, ...rest }: Props) {
  const rows = rowsOf(fields);
  const list = useRows(rows, (options) => onChange({ options }));
  /** Those that came later unfold. The others were there from the start. */
  const [atFirst] = useState(rows.length);
  const editor = (row: OptionRow) => (
    <OptionFields
      {...rest}
      kind={fields.kind}
      row={row}
      currency={fields.currency}
      errors={errors?.options[row.key]}
      onChange={(changed) =>
        // All rows, not only the visible ones: the rest stays in case they switch back.
        onChange({ options: withChange(fields.options, row.key, changed) })
      }
    />
  );

  if (fields.kind !== "any_one") return editor(rows[0]!);
  return (
    <div className="grid gap-4">
      {rows.map((row, index) => {
        const name = m.option_number({ number: index + 1 });
        return (
          <div
            key={row.key}
            role="group"
            aria-label={name}
            className={`grid gap-3 rounded-md bg-tint p-3 ${index < atFirst ? "" : "motion-safe:animate-unfold"}`}
          >
            <Field label={name} error={errors?.options[row.key]?.label}>
              {(control) => (
                <input
                  {...control}
                  value={row.label}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(event) =>
                    onChange({
                      options: withChange(fields.options, row.key, { label: event.target.value }),
                    })
                  }
                />
              )}
            </Field>
            {editor(row)}
            {rows.length > 2 && (
              <Button
                look="plain"
                className="-my-1.5 -ml-2 justify-self-start"
                onClick={() => list.remove(row.key)}
              >
                <Icon name="remove" />
                {m.remove_option({ number: index + 1 })}
              </Button>
            )}
          </div>
        );
      })}
      {rows.length < LIMITS.optionsPerWish && (
        <Button
          ref={list.adder}
          look="quiet"
          className="-ml-2 justify-self-start"
          onClick={() => onChange({ options: [...rows, emptyOption()] })}
        >
          <Icon name="plus" />
          {m.add_option()}
        </Button>
      )}
    </div>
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

type OptionFieldsProps = Pick<Props, "shops" | "filled" | "isNew" | "isLacking"> & {
  kind: Kind;
  row: OptionRow;
  currency: Currency;
  errors: OptionErrors | undefined;
  onChange: (changed: Partial<OptionRow>) => void;
};

function OptionFields({ kind, row, currency, errors, onChange, ...props }: OptionFieldsProps) {
  const shops = useRows(row.offers, (offers) => onChange({ offers }));
  /** The one that was just asked for. */
  const [added, setAdded] = useState<string | null>(null);
  const price = (
    <AmountField
      label={amountLabel(kind, currency)}
      icon="tag"
      error={errors?.amount}
      isFilled={props.filled.includes(row.key)}
      value={row.amount}
      onChange={(amount) => onChange({ amount })}
    />
  );
  if (hasNoShops(kind)) return price;
  const isWebsite = kind === "experience";
  const canAdd = row.offers.length < LIMITS.offersPerOption && row.offers.every(({ url }) => url.trim());
  const adder = canAdd && (
    <Button
      ref={shops.adder}
      look="quiet"
      className="-mr-2 ml-auto"
      onClick={() => {
        const offer = emptyOffer();
        setAdded(offer.key);
        onChange({ offers: [...row.offers, offer] });
      }}
    >
      <Icon name="plus" className="size-4" />
      {isWebsite ? m.add_website() : m.add_shop()}
    </Button>
  );
  return (
    <div className="grid gap-4">
      {row.offers.map((offer, index) => (
        <OfferFields
          key={offer.key}
          kind={kind}
          row={offer}
          number={index + 1}
          isOnly={row.offers.length === 1}
          isAdded={offer.key === added}
          // The price of the idea is beside its first shop, and any other shop can have its own.
          price={index === 0 && price}
          seenAt={seenAt(offer, row.amount, currency)}
          errors={errors?.offers[offer.key]}
          page={props.shops.rowFor(offer.key)}
          hint={props.isNew && !offer.url && !isWebsite ? m.shop_link_magic() : undefined}
          isLacking={props.isLacking}
          onChange={(changed) => onChange({ offers: withChange(row.offers, offer.key, changed) })}
          onRemove={() => shops.remove(offer.key)}
        >
          {index === row.offers.length - 1 && adder}
        </OfferFields>
      ))}
    </div>
  );
}

function amountLabel(kind: Kind, currency: Currency): string {
  if (kind === "contribution") return m.target_in({ currency });
  return kind === "surprise" ? m.budget_in({ currency }) : m.price_in({ currency });
}

type OfferFieldsProps = {
  kind: Kind;
  row: OfferRow;
  number: number;
  isOnly: boolean;
  isAdded: boolean;
  price: ReactNode;
  /** When the shop had this price, if it did. */
  seenAt: number | undefined;
  hint: string | undefined;
  errors: OptionErrors["offers"][string] | undefined;
  page: RowPage;
  isLacking: boolean;
  onChange: (changed: Partial<OfferRow>) => void;
  onRemove: () => void;
  /** For adding another one. */
  children: ReactNode;
};

function OfferFields(props: OfferFieldsProps) {
  const { kind, row, number, isOnly, price, errors, page, onChange } = props;
  /** What it was when the form opened. Only a new link is looked at without being asked. */
  const [saved] = useState(row.url);
  const isWebsite = kind === "experience";
  const first = isWebsite ? m.website_first() : m.shop_link_first();
  const other = isWebsite ? m.website_link({ number }) : m.shop_link({ number });
  // The price of the only shop is that of the idea, unless they were different once.
  const hasOwnPrice = !isOnly || row.amount !== "";
  const remove = (
    <Button look="plain" className="-ml-2" onClick={props.onRemove}>
      <Icon name="remove" />
      {isWebsite ? m.remove_website({ number }) : m.remove_shop({ number })}
    </Button>
  );
  return (
    <div>
      <div className={price || hasOwnPrice ? "grid items-start gap-4 sm:grid-cols-[1fr_12rem]" : ""}>
        <Field
          label={number === 1 ? first : other}
          icon="link"
          isBusy={page.isLooking(row.url)}
          hint={props.hint}
          error={errors?.url}
        >
          {(control) => (
            <input
              {...control}
              autoFocus={props.isAdded}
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
        {price}
        {hasOwnPrice && (
          <AmountField
            label={m.shop_price()}
            error={errors?.amount}
            className={price ? "sm:col-start-2" : ""}
            value={row.amount}
            onChange={(amount) => onChange({ amount })}
          />
        )}
      </div>
      <ShopPage
        url={row.url}
        row={page}
        otherwise={props.seenAt !== undefined && seenText(props.seenAt)}
        isLacking={props.isLacking}
        canBring={!isWebsite}
      >
        {!isOnly && remove}
        {props.children}
      </ShopPage>
    </div>
  );
}
