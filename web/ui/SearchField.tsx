import type { Ref } from "react";
import { m } from "../paraglide/messages.js";
import { inputStyle } from "./Field.tsx";
import { Icon } from "./Icon.tsx";

type Props = {
  ref?: Ref<HTMLInputElement>;
  value: string;
  className?: string;
  inputClassName?: string;
  onFocus?: () => void;
  onChange: (value: string) => void;
};

export function SearchField({ ref, value, onFocus, onChange, ...props }: Props) {
  const { className = "", inputClassName = "" } = props;
  return (
    <label className={`relative min-w-0 flex-1 ${className}`}>
      <span className="sr-only">{m.find_idea()}</span>
      <Icon
        name="search"
        className="pointer-events-none absolute top-1/2 left-3 size-6 -translate-y-1/2 text-muted"
      />
      <input
        ref={ref}
        type="search"
        placeholder={m.find_idea()}
        value={value}
        autoComplete="off"
        className={`${inputStyle} pl-11 ${inputClassName}`}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
