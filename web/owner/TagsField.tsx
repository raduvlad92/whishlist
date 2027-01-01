import { useRef } from "react";
import { readTags, tagKey, uniqueTags } from "../../shared/tags.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";

type Props = {
  value: string;
  /** Tags of the other ideas, offered so that the same thing keeps the same name. */
  known: string[];
  error: string | undefined;
  onChange: (value: string) => void;
};

export function TagsField({ value, known, error, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const used = readTags(value);
  const others = uniqueTags(known).filter(
    (tag) => !used.some((other) => tagKey(other) === tagKey(tag)),
  );
  return (
    <div>
      <Field label={m.tags()} example={m.tags_example()} hint={m.tags_hint()} error={error}>
        {(control) => (
          <input
            {...control}
            ref={input}
            value={value}
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="text-muted">{m.tags_known()}</p>
          {others.map((tag) => (
            <Button
              key={tag}
              look="quiet"
              aria-label={m.add_tag({ tag })}
              onClick={() => {
                onChange([...used, tag].join(", "));
                // This button is gone now.
                input.current?.focus();
              }}
            >
              {tag}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
