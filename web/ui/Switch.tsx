import { type ReactNode, useId } from "react";
import { type IconName, LiveIcon } from "./Icon.tsx";

type Props = {
  icon: IconName;
  title: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: () => void;
};

/** Something that is either on or off, as a row in a `Panel`. All of it can be pressed. */
export function Switch({ icon, title, hint, checked, onChange }: Props) {
  const id = useId();
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-tint active:bg-tint has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-accent">
      <LiveIcon
        state={String(checked)}
        name={icon}
        className={`size-6 ${checked ? "text-accent" : "text-muted"}`}
      />
      <span className="min-w-0 flex-1">
        <span id={id} className="block leading-snug font-bold wrap-anywhere">
          {title}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-sm text-muted">
            {hint}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-labelledby={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="switch"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}
