import type { ComponentProps } from "react";

const looks = {
  primary: "bg-accent text-on-accent hover:bg-accent-strong",
  secondary: "border border-accent text-accent hover:bg-surface",
  /** For actions beside more important ones. */
  quiet: "text-accent underline underline-offset-4 hover:text-accent-strong",
};

type Look = keyof typeof looks;

export const buttonStyle = (look: Look = "primary", className = "") =>
  `inline-flex min-h-11 items-center justify-center rounded-full font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${look === "quiet" ? "px-2" : "px-5"} ${looks[look]} ${className}`;

type ButtonProps = ComponentProps<"button"> & { look?: Look };

export function Button({ look = "primary", className = "", ...props }: ButtonProps) {
  return <button type="button" className={buttonStyle(look, className)} {...props} />;
}
