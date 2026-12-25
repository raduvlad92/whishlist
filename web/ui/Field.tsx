import type { ReactNode } from "react";
import { useId } from "react";

export const inputStyle =
  "min-h-11 w-full rounded-xl border border-muted bg-surface px-3 py-2 aria-invalid:border-danger";

type Control = {
  id: string;
  className: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
};

type Props = {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** Receives everything that ties the control to its label, hint and error. */
  children: (control: Control) => ReactNode;
};

export function Field({ label, hint, error, children }: Props) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <div className="mt-1">
        {children({
          id,
          className: inputStyle,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": described || undefined,
        })}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
