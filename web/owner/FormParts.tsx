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
