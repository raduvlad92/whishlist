import { m } from "../paraglide/messages.js";
import { Field } from "./Field.tsx";
import type { IconName } from "./Icon.tsx";

type Props = {
  label: string;
  hint?: string | undefined;
  error: string | undefined;
  icon?: IconName;
  isFilled?: boolean | undefined;
  /** For a field that would be wider than any amount. */
  className?: string;
  value: string;
  onChange: (value: string) => void;
};

export function AmountField({ value, onChange, ...field }: Props) {
  return (
    <Field example={m.amount_example()} {...field}>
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
