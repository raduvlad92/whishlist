import { Link } from "react-router";
import { CURRENCIES, type Currency } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Notice } from "./Screen.tsx";

export function CurrencyField(props: { value: Currency; onChange: (value: Currency) => void }) {
  return (
    <Field label={m.currency()}>
      {(control) => (
        <select
          {...control}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value as Currency)}
        >
          {CURRENCIES.map((currency) => (
            <option key={currency}>{currency}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

type AmountFieldProps = {
  label: string;
  hint?: string | undefined;
  error: string | undefined;
  value: string;
  onChange: (value: string) => void;
};

export function AmountField({ value, onChange, ...field }: AmountFieldProps) {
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

type ChoiceProps = {
  type: "radio" | "checkbox";
  name?: string;
  title: string;
  hint?: string | undefined;
  checked: boolean;
  invalid?: boolean;
  onChange: () => void;
};

/** A radio button or checkbox whose whole box can be pressed. */
export function Choice({ title, hint, invalid = false, ...input }: ChoiceProps) {
  return (
    <label className="flex gap-3 rounded-xl border border-muted bg-surface p-3 has-checked:border-accent has-checked:ring-1 has-checked:ring-accent">
      <input
        {...input}
        aria-invalid={invalid || undefined}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
      <span className="min-w-0 wrap-anywhere">
        <span className="block font-semibold">{title}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

type FooterProps = {
  saving: boolean;
  problem: string | null;
  conflict: boolean;
  /** Replaces what is in the form with what is saved now. */
  onReload: () => void;
  back: string;
};

/** Save and cancel, and what to do when the same thing was edited somewhere else. */
export function FormFooter({ saving, problem, conflict, onReload, back }: FooterProps) {
  return (
    <>
      {problem && <Notice>{problem}</Notice>}
      {conflict && (
        <Notice>
          <p>{m.edit_conflict()}</p>
          <Button look="secondary" className="mt-3" onClick={onReload}>
            {m.load_latest()}
          </Button>
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? m.saving() : conflict ? m.save_anyway() : m.save()}
        </Button>
        <Link to={back} className={buttonStyle("secondary")}>
          {m.cancel()}
        </Link>
      </div>
    </>
  );
}
