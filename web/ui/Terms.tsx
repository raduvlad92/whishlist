import type { Term } from "../../shared/kinds.ts";
import { termText } from "./words.ts";

/** What matters about an idea. */
export function Terms({ terms }: { terms: Term[] }) {
  if (terms.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-[fit-content(45%)_1fr] gap-x-4 gap-y-1">
      {terms.map(({ name, text }) => (
        <div key={name} className="contents">
          <dt className="text-muted">{termText(name)}</dt>
          <dd className="font-medium whitespace-pre-line wrap-anywhere">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
