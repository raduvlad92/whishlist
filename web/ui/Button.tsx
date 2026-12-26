import type { ComponentProps } from "react";

/**
 * The one thing to do next stands on an edge, like a key. Everything else lies flat. High contrast
 * colours take away the edge and all colour, so there a border or a line says "press me".
 */
const looks = {
  primary:
    "min-h-12 bg-accent px-5 text-on-accent shadow-[0_3px_0_var(--color-accent-strong)] hover:bg-accent-strong active:translate-y-0.75 active:shadow-none forced-colors:border-2",
  secondary: "min-h-12 border-2 border-accent bg-surface px-4.5 text-accent hover:bg-tint",
  /** For one of several equal choices, where a column of strong buttons would shout. */
  choice:
    "min-h-11 border-2 border-accent bg-surface px-3.5 text-accent hover:bg-accent hover:text-on-accent",
  /** For actions beside more important ones. */
  quiet:
    "min-h-11 px-2 text-accent decoration-2 underline-offset-4 hover:underline forced-colors:underline",
  /** For ways out, and for whatever ends or removes something. */
  plain:
    "min-h-11 px-2 text-muted decoration-2 underline-offset-4 hover:text-ink hover:underline forced-colors:underline",
};

type Look = keyof typeof looks;

export const buttonStyle = (look: Look = "primary", className = "") =>
  `inline-flex min-w-11 items-center justify-center gap-2 rounded-md py-1.5 text-center leading-tight font-bold transition-[translate,background-color] duration-100 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${looks[look]} ${className}`;

type ButtonProps = ComponentProps<"button"> & {
  look?: Look;
  /**
   * Waits for an answer and ignores presses until then. Unlike `disabled`, it keeps the focus, for
   * a button that is still there afterwards.
   */
  busy?: boolean;
};

export function Button({ look = "primary", className = "", busy, onClick, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={buttonStyle(look, className)}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
      {...props}
    />
  );
}
