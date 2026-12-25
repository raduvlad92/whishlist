import type { TermName } from "../../shared/kinds.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";
import { termText } from "../ui/words.ts";

type Props = {
  name: TermName;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
};

/** Something that matters about an idea of this type, in the organiser's own words. */
export function TermField({ name, value, error, onChange }: Props) {
  const label = termText(name);
  return (
    <Field
      label={name === "must" ? label : m.optional({ label })}
      hint={hintFor(name)}
      error={error}
    >
      {(control) => (
        <textarea
          {...control}
          rows={2}
          maxLength={LIMITS.termLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

function hintFor(name: TermName): string {
  switch (name) {
    case "must":
      return m.term_must_hint();
    case "likes":
      return m.term_likes_hint();
    case "avoid":
      return m.term_avoid_hint();
    case "where":
      return m.term_where_hint();
    case "when":
      return m.term_when_hint();
  }
}
