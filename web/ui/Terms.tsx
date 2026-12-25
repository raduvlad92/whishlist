import type { Kind, Term } from "../../shared/kinds.ts";
import { kindText, termText } from "./words.ts";

/** What type of idea it is, unless that is obvious, and what matters about it. */
export function Terms({ kind, terms }: { kind: Kind; terms: Term[] }) {
  const type = kindText(kind);
  return (
    <>
      {type && <p className="mt-2 text-sm font-semibold">{type}</p>}
      {terms.length > 0 && (
        <dl className="mt-2 grid gap-2">
          {terms.map(({ name, text }) => (
            <div key={name}>
              <dt className="text-sm text-muted">{termText(name)}</dt>
              <dd className="whitespace-pre-line wrap-anywhere">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
