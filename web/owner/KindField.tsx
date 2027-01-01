import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Kind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Icon, LiveIcon } from "../ui/Icon.tsx";
import { kindIcon } from "../ui/words.ts";

type Props = { value: Kind; onChange: (kind: Kind) => void };

/**
 * What type of idea it is, in one line. Most ideas are one specific thing, so nobody has to read
 * about the other types before they ask.
 */
export function KindField({ value, onChange }: Props) {
  const kinds = [
    { kind: "exact", name: m.exact(), hint: m.exact_hint() },
    { kind: "any_one", name: m.any_one(), hint: m.any_one_hint() },
    { kind: "similar", name: m.similar(), hint: m.similar_hint() },
    { kind: "surprise", name: m.surprise(), hint: m.surprise_hint() },
    { kind: "experience", name: m.experience(), hint: m.experience_hint() },
    { kind: "contribution", name: m.contribution(), hint: m.contribution_hint() },
  ] as const;
  const [isOpen, setIsOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const { name } = kinds.find(({ kind }) => kind === value)!;
  const choose = (kind: Kind) => {
    flushSync(() => {
      setIsOpen(false);
      onChange(kind);
    });
    opener.current?.focus();
  };
  return (
    <div onKeyDown={({ key }) => key === "Escape" && isOpen && choose(value)}>
      <Button
        ref={opener}
        look="quiet"
        className="-my-1.5 -ml-1"
        aria-label={`${m.kind_question()} ${name}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <LiveIcon state={value} name={kindIcon[value]} className="size-6" />
        {name}
        <Icon name={isOpen ? "up" : "down"} className="size-4" />
      </Button>
      {isOpen && (
        <ul
          aria-label={m.kind_question()}
          className="mt-2 divide-y divide-line overflow-hidden rounded-md border-2 border-edge motion-safe:animate-unfold"
        >
          {kinds.map(({ kind, name, hint }) => (
            <li key={kind}>
              <button
                type="button"
                aria-pressed={kind === value}
                className={`flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left leading-snug focus-visible:-outline-offset-3 ${kind === value ? "bg-tint" : "hover:bg-tint active:bg-tint"}`}
                onClick={() => choose(kind)}
              >
                <Icon name={kindIcon[kind]} className="size-7 stroke-[1.5] text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{name}</span>
                  <span className="block text-sm text-muted">{hint}</span>
                </span>
                {kind === value && <Icon name="check" className="size-5 text-accent" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
