import { amountText, type Currency, parseAmount } from "../../shared/money.ts";
import { type WishInput, wishInput } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import type { OwnWish } from "./ListPage.tsx";

export type OptionRow = {
  /** Identifies the row on screen, also before it has been saved. */
  key: string;
  id: string | null;
  label: string;
  amount: string;
};

export type WishFields = {
  kind: OwnWish["kind"];
  title: string;
  note: string;
  currency: Currency;
  options: OptionRow[];
};

export const emptyRow = (): OptionRow => ({
  key: crypto.randomUUID(),
  id: null,
  label: "",
  amount: "",
});

export function fieldsOf(wish: OwnWish | null, listCurrency: Currency): WishFields {
  if (!wish) {
    const options = [emptyRow()];
    return { kind: "exact", title: "", note: "", currency: listCurrency, options };
  }
  return {
    kind: wish.kind,
    title: wish.title,
    note: wish.note ?? "",
    currency: wish.options.find(({ price }) => price)?.price?.currency ?? listCurrency,
    options: wish.options.map(({ id, label, price }) => ({
      key: id,
      id,
      label,
      amount: price ? amountText(price) : "",
    })),
  };
}

/** Switching types keeps everything typed so far. "Any one of these" needs a second row. */
export function withKind(fields: WishFields, kind: WishFields["kind"]): WishFields {
  const tooFew = kind === "any_one" && fields.options.length < 2;
  return { ...fields, kind, options: tooFew ? [...fields.options, emptyRow()] : fields.options };
}

/** Only the first row counts for "Exactly this". The rest stays in case they switch back. */
export const rowsOf = ({ kind, options }: WishFields) =>
  kind === "exact" ? options.slice(0, 1) : options;

export type WishErrors = {
  title: string | undefined;
  options: Record<string, { label: string | undefined; amount: string | undefined }>;
};

/** What the form says, ready to save, or what still has to be fixed. */
export function readFields(fields: WishFields): { wish: WishInput | null; errors: WishErrors } {
  const { kind, title, note, currency } = fields;
  const rows = rowsOf(fields).map((row) => ({ ...row, amountMinor: parseAmount(row.amount) }));
  const errors: WishErrors = {
    title: title.trim() ? undefined : m.idea_title_missing(),
    options: Object.fromEntries(
      rows.map(({ key, label, amount, amountMinor }) => [
        key,
        {
          label: kind === "any_one" && !label.trim() ? m.option_label_missing() : undefined,
          amount: amount.trim() && amountMinor === null ? m.amount_unclear() : undefined,
        },
      ]),
    ),
  };
  if (errors.title || Object.values(errors.options).some(({ label, amount }) => label || amount)) {
    return { wish: null, errors };
  }
  const options = rows.map(({ id, label, amountMinor }) => ({
    id,
    label,
    price: amountMinor === null ? null : { amountMinor, currency },
  }));
  return { wish: wishInput.parse({ kind, title, note, options }), errors };
}
