import { Field } from "./Field.tsx";

type Props = {
  label: string;
  hint?: string | undefined;
  error: string | undefined;
  /** What counts as long as nothing is typed here. */
  placeholder?: string;
  /** For a field that would be wider than any amount. */
  className?: string;
  value: string;
  onChange: (value: string) => void;
};

export function AmountField({ value, placeholder, className = "", onChange, ...field }: Props) {
  return (
    <Field {...field}>
      {(control) => (
        <input
          {...control}
          className={`${control.className} ${className}`}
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
