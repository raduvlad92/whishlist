import { useState } from "react";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";
import { explainRoom } from "./refusals.ts";

type Props = {
  value: string;
  /** Everyone the organiser has saved something for. */
  people: string[];
  error: string | undefined;
  onChange: (profileName: string) => void;
};

const NEW = "new";

/** Offers the people already known, so that nobody ends up twice under two spellings. */
export function PersonField({ value, people, error, onChange }: Props) {
  const known = people.indexOf(value);
  const [isNew, setIsNew] = useState(people.length === 0);
  const hint = explainRoom("profiles", people.length) ?? m.profile_name_hint();
  const nickname = (label: string) => (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <input
          {...control}
          value={value}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
  if (people.length === 0) return nickname(m.profile_name());
  return (
    <div className="grid gap-4">
      <Field label={m.profile_name()} error={isNew ? undefined : error}>
        {(control) => (
          <select
            {...control}
            // Positions, because a nickname could be any word.
            value={isNew ? NEW : known < 0 ? "" : known}
            onChange={(event) => {
              const chosen = event.target.value;
              setIsNew(chosen === NEW);
              onChange(people[Number(chosen || Number.NaN)] ?? "");
            }}
          >
            <option value="" disabled>
              {m.choose_person()}
            </option>
            {people.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
            <option value={NEW}>{m.someone_new()}</option>
          </select>
        )}
      </Field>
      {isNew && nickname(m.nickname())}
    </div>
  );
}
