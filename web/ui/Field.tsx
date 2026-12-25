import type { ReactNode } from "react";
import { useId } from "react";

export const inputStyle =
  "min-h-12 w-full rounded-md border-2 border-edge bg-surface px-3 py-2 placeholder:text-muted hover:border-accent focus-visible:border-accent aria-invalid:border-danger";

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
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
      )}
      <div className="mt-1.5">
        {children({
          id,
          className: inputStyle,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": described || undefined,
        })}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
