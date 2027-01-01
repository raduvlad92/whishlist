import { useId } from "react";
import type { Copies } from "../../shared/commitments.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { LiveIcon } from "../ui/Icon.tsx";

type Props = { value: Copies; onChange: (copies: Copies) => void };

/** How many people can get one each, as a row in a `Panel`. */
export function CopiesField({ value, onChange }: Props) {
  const id = useId();
  const isSeveral = value !== 1;
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-3 px-4 py-1.5">
      <LiveIcon
        state={String(value)}
        name="stack"
        className={`size-6 ${isSeveral ? "text-accent" : "text-muted"}`}
      />
      <label htmlFor={id} className="min-w-0 flex-1 font-bold">
        {m.copies_question()}
      </label>
      <select
        id={id}
        aria-describedby={`${id}-hint`}
        value={value}
        className="min-h-11 min-w-0 cursor-pointer rounded-md border-2 border-edge bg-surface pl-3 font-bold text-accent hover:border-accent"
        onChange={({ target }) =>
          onChange(target.value === "any" ? "any" : Number(target.value))
        }
      >
        <option value={1}>{m.copies_one()}</option>
        {Array.from({ length: LIMITS.copies - 1 }, (_, index) => (
          <option key={index}>{index + 2}</option>
        ))}
        <option value="any">{m.copies_any()}</option>
      </select>
      <p id={`${id}-hint`} className="w-full pb-1 pl-9 text-sm text-muted empty:hidden">
        {isSeveral && m.copies_hint()}
      </p>
    </div>
  );
}
