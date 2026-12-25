import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Currency } from "../../shared/money.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { Loading, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import {
  emptyRow,
  fieldsOf,
  type OptionRow,
  readFields,
  rowsOf,
  type WishErrors,
  type WishFields,
  withKind,
} from "./wishForm.ts";

/** Adds an idea, or edits the one that the address names. */
export function WishPage() {
  const { listId, wishId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  if (list === undefined) return <Loading />;
  if (list === null) return <Missing />;
  if (!wishId) return <WishEditor list={list} wish={null} />;
  const wish = list.wishes.find(({ id }) => id === wishId);
  return wish ? <WishEditor list={list} wish={wish} /> : <Missing />;
}

function WishEditor({ list, wish }: { list: OwnList; wish: OwnWish | null }) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const update = useMutation(api.owner.wishes.update);
  const [fields, setFields] = useState(() => fieldsOf(wish, list.currency));
  const [revision, setRevision] = useState(wish?.revision ?? 0);
  const change = (changed: Partial<WishFields>) => setFields({ ...fields, ...changed });

  const { wish: input, errors } = readFields(fields);
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(
    input !== null,
    async () => {
      if (!input) return;
      if (wish) {
        // Saving again after being told about a conflict means "use mine".
        const base = status.conflict ? wish.revision : revision;
        await update({ wishId: wish.id, revision: base, wish: input });
      } else {
        await add({ listId: list.id, wish: input });
      }
      void navigate(`/lists/${list.id}`);
    },
  );
  const reload = () => {
    setFields(fieldsOf(wish, list.currency));
    setRevision(wish?.revision ?? 0);
    dismissConflict();
  };

  const locked = wish?.kindLocked ?? false;
  return (
    <Screen title={wish ? m.edit_idea_title() : m.add_idea()}>
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-5">
        <Field label={m.idea_title()} error={showErrors ? errors.title : undefined}>
          {(control) => (
            <input
              {...control}
              value={fields.title}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => change({ title: event.target.value })}
            />
          )}
        </Field>
        <KindField
          value={fields.kind}
          locked={locked}
          onChange={(kind) => setFields(withKind(fields, kind))}
        />
        <Options fields={fields} errors={showErrors ? errors : null} onChange={change} />
        <CurrencyField value={fields.currency} onChange={(currency) => change({ currency })} />
        <Field label={m.note()} hint={m.note_hint()}>
          {(control) => (
            <textarea
              {...control}
              rows={3}
              maxLength={1000}
              value={fields.note}
              onChange={(event) => change({ note: event.target.value })}
            />
          )}
        </Field>
        <FormFooter {...status} onReload={reload} back={`/lists/${list.id}`} />
      </form>
    </Screen>
  );
}

type Kind = WishFields["kind"];

function KindField(props: { value: Kind; locked: boolean; onChange: (kind: Kind) => void }) {
  const kinds = [
    { kind: "exact", name: m.exact(), hint: m.exact_hint() },
    { kind: "any_one", name: m.any_one(), hint: m.any_one_hint() },
  ] as const;
  return (
    <fieldset disabled={props.locked}>
      <legend className="font-semibold">{m.kind_question()}</legend>
      {props.locked && <p className="text-sm text-muted">{m.kind_locked()}</p>}
      <div className="mt-1 grid gap-2 sm:grid-cols-2">
        {kinds.map(({ kind, name, hint }) => (
          <label
            key={kind}
            className="flex gap-3 rounded-xl border border-muted bg-surface p-3 has-checked:border-accent has-checked:ring-1 has-checked:ring-accent"
          >
            <input
              type="radio"
              name="kind"
              checked={props.value === kind}
              onChange={() => props.onChange(kind)}
              className="mt-1 size-5 shrink-0 accent-accent"
            />
            <span>
              <span className="block font-semibold">{name}</span>
              <span className="block text-sm text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type OptionsProps = {
  fields: WishFields;
  errors: WishErrors | null;
  onChange: (changed: Pick<WishFields, "options">) => void;
};

function Options({ fields, errors, onChange }: OptionsProps) {
  const rows = rowsOf(fields);
  const [first] = rows;
  const changeRow = (key: string) => (changed: Partial<OptionRow>) =>
    onChange({
      options: fields.options.map((row) => (row.key === key ? { ...row, ...changed } : row)),
    });

  if (fields.kind === "exact") {
    return (
      <OptionFields
        row={first!}
        label={m.details()}
        hint={m.details_hint()}
        currency={fields.currency}
        errors={errors?.options[first!.key]}
        onChange={changeRow(first!.key)}
      />
    );
  }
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
            <OptionFields
              row={row}
              label={name}
              currency={fields.currency}
              errors={errors?.options[row.key]}
              onChange={changeRow(row.key)}
            />
            {rows.length > 2 && (
              <Button
                look="quiet"
                className="mt-2 -ml-2"
                aria-label={m.remove_option({ number: index + 1 })}
                onClick={() => onChange({ options: rows.filter(({ key }) => key !== row.key) })}
              >
                {m.remove()}
              </Button>
            )}
          </div>
        );
      })}
      {rows.length < LIMITS.optionsPerWish && (
        <Button
          look="secondary"
          className="justify-self-start"
          onClick={() => onChange({ options: [...rows, emptyRow()] })}
        >
          {m.add_option()}
        </Button>
      )}
    </>
  );
}

type OptionFieldsProps = {
  row: OptionRow;
  label: string;
  hint?: string;
  currency: Currency;
  errors: WishErrors["options"][string] | undefined;
  onChange: (changed: Partial<OptionRow>) => void;
};

function OptionFields({ row, label, hint, currency, errors, onChange }: OptionFieldsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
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
      {/* A hint beside a hint, so that both inputs start at the same height. */}
      <Field
        label={m.price_in({ currency })}
        hint={hint && m.price_hint()}
        error={errors?.amount}
      >
        {(control) => (
          <input
            {...control}
            value={row.amount}
            inputMode="decimal"
            autoComplete="off"
            onChange={(event) => onChange({ amount: event.target.value })}
          />
        )}
      </Field>
    </div>
  );
}
