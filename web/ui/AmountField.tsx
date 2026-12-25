import { Field } from "./Field.tsx";

type Props = {
  label: string;
  hint?: string | undefined;
  error: string | undefined;
  /** What counts as long as nothing is typed here. */
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
};

export function AmountField({ value, placeholder, onChange, ...field }: Props) {
  return (
    <Field {...field}>
      {(control) => (
        <input
          {...control}
          value={value}
          placeholder={placeholder}
          inputMode="decimal"
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
