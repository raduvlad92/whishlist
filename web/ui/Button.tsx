import type { ComponentProps } from "react";

/** The one thing to do next stands on an edge, like a key. Everything else lies flat. */
const looks = {
  primary:
    "min-h-12 bg-accent px-5 text-on-accent shadow-[0_3px_0_var(--color-accent-strong)] hover:bg-accent-strong active:translate-y-0.75 active:shadow-none",
  secondary: "min-h-12 border-2 border-accent bg-surface px-4.5 text-accent hover:bg-tint",
  /** For one of several equal choices, where a row of strong buttons would shout. */
  soft: "min-h-11 bg-tint px-4 text-accent hover:bg-accent hover:text-on-accent",
  /** For actions beside more important ones. */
  quiet:
    "min-h-11 px-2 text-accent underline decoration-accent/40 decoration-2 underline-offset-4 hover:decoration-accent",
};

type Look = keyof typeof looks;

export const buttonStyle = (look: Look = "primary", className = "") =>
  `inline-flex items-center justify-center gap-2 rounded-md py-1.5 text-center leading-tight font-bold transition-[translate,background-color] duration-100 disabled:cursor-not-allowed disabled:opacity-60 ${looks[look]} ${className}`;

type ButtonProps = ComponentProps<"button"> & { look?: Look };

export function Button({ look = "primary", className = "", ...props }: ButtonProps) {
  return <button type="button" className={buttonStyle(look, className)} {...props} />;
}
