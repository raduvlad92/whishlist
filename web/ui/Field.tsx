import type { ReactNode } from "react";
import { useId } from "react";
import { Icon, type IconName } from "./Icon.tsx";

/** For a field without a label of its own, such as one for searching. */
export const inputStyle =
  "min-h-12 w-full rounded-md border-2 border-edge bg-surface px-3 py-2 placeholder:text-muted hover:border-accent focus-visible:border-accent aria-invalid:border-danger";

type Control = {
  id: string;
  className: string;
  placeholder: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
};

type Props = {
  label: string;
  /** What could be in here. It is there from the moment someone starts until they type. */
  example?: string | undefined;
  /** Only what has to be known and can't be seen. It stays below the field. */
  hint?: string | undefined;
  error?: string | undefined;
  /** Helps to find the field again. */
  icon?: IconName | undefined;
  /** Somebody is looking at what was typed. */
  isBusy?: boolean | undefined;
  /** It was just filled in, and not by the person who looks at it. */
  isFilled?: boolean | undefined;
  /** For one that would be wider than anything it can hold. */
  className?: string;
  /** Receives everything that ties the control to its label, hint and error. */
  children: (control: Control) => ReactNode;
};

/**
 * An empty field says in large letters what belongs in it. As soon as there is something, the same
 * words are small and above it, so nobody has to remember what a field was about.
 */
export function Field({ label, example, hint, error, children, ...look }: Props) {
  const { icon, isBusy = false, isFilled = false, className = "" } = look;
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={`min-w-0 ${className}`}>
      <div className={`field ${isFilled ? "motion-safe:animate-filled" : ""}`}>
        {icon && (
          <Icon
            name={isBusy ? "busy" : icon}
            className={`ml-3 size-5 self-center text-accent ${isBusy ? "motion-safe:animate-spin" : ""}`}
          />
        )}
        <div className="min-w-0 flex-1">
          <label htmlFor={id}>{label}</label>
          {children({
            id,
            className: "",
            // The styles ask whether there is one, which means that nothing was typed yet.
            placeholder: example ?? " ",
            "aria-invalid": error ? true : undefined,
            "aria-describedby": described || undefined,
          })}
        </div>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 font-medium text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
