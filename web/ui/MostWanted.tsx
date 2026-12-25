import { m } from "../paraglide/messages.js";

export function MostWanted() {
  return (
    <p className="mt-1">
      <span className="inline-block rounded-full border border-accent px-3 py-0.5 text-sm font-semibold text-accent">
        {m.most_wanted()}
      </span>
    </p>
  );
}
