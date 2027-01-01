import type { ReactNode } from "react";

type Props = {
  type: "radio" | "checkbox";
  name?: string;
  title: string;
  hint?: ReactNode;
  /** In front of the title. */
  picture?: ReactNode;
  /** At the other end of the line. */
  aside?: string | null;
  checked: boolean;
  isFlat?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  onChange: () => void;
};

/** A radio button or checkbox whose whole box can be pressed. Flat ones share a box with others. */
export function Choice({ title, hint, picture, aside, isFlat = false, ...props }: Props) {
  const { invalid = false, ...input } = props;
  return (
    <label
      className={`flex gap-x-3 p-3 ${aside && picture ? "max-[22.5rem]:flex-wrap" : ""} ${input.disabled ? "" : "cursor-pointer"} ${isFlat ? "has-enabled:hover:bg-tint" : "rounded-md border-2 border-edge bg-surface hover:border-accent has-checked:border-accent has-checked:bg-tint"}`}
    >
      <input
        {...input}
        aria-invalid={invalid || undefined}
        className={`size-5 shrink-0 accent-accent ${picture ? "self-center" : "mt-0.5"}`}
      />
      {picture}
      <span className={`min-w-0 flex-1 wrap-anywhere max-[22.5rem]:basis-[min-content] ${picture ? "self-center" : ""}`}>
        <span className={`block font-bold long-words ${input.disabled ? "text-muted" : ""}`}>
          {title}
        </span>
        {hint && <span className="block text-muted">{hint}</span>}
      </span>
      {aside && (
        <span
          className={`shrink-0 font-bold tabular-nums ${picture ? "self-center max-[22.5rem]:basis-full max-[22.5rem]:pl-21" : ""} ${input.disabled ? "text-muted" : ""}`}
        >
          {aside}
        </span>
      )}
    </label>
  );
}
