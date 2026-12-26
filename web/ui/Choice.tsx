import type { ReactNode } from "react";

type Props = {
  type: "radio" | "checkbox";
  name?: string;
  title: string;
  hint?: ReactNode;
  checked: boolean;
  isFlat?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  onChange: () => void;
};

/** A radio button or checkbox whose whole box can be pressed. Flat ones share a box with others. */
export function Choice({ title, hint, isFlat = false, invalid = false, ...input }: Props) {
  return (
    <label
      className={`flex gap-3 p-3 ${input.disabled ? "" : "cursor-pointer"} ${isFlat ? "has-enabled:hover:bg-tint" : "rounded-md border-2 border-edge bg-surface hover:border-accent has-checked:border-accent has-checked:bg-tint"}`}
    >
      <input
        {...input}
        aria-invalid={invalid || undefined}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
      <span className="min-w-0 wrap-anywhere">
        <span className={`block font-bold long-words ${input.disabled ? "text-muted" : ""}`}>
          {title}
        </span>
        {hint && <span className="block text-muted">{hint}</span>}
      </span>
    </label>
  );
}
