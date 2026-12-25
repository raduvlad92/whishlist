import type { ButtonHTMLAttributes } from "react";

const looks = {
  primary: "bg-accent text-on-accent hover:bg-accent-strong",
  secondary: "border border-accent text-accent hover:bg-surface",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof looks };

export function Button({ look = "primary", className = "", ...props }: Props) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-full px-5 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${looks[look]} ${className}`}
      {...props}
    />
  );
}
