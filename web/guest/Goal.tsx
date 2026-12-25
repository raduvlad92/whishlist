import type { Progress } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { amountOf } from "../ui/words.ts";
import { Bar } from "./Bar.tsx";

/** How far a contribution has come. Before the first pledge, the target says it all. */
export function Goal({ progress: { target, missing } }: { progress: Progress }) {
  const pledged = target.amountMinor - missing.amountMinor;
  if (pledged === 0) return null;
  return (
    <div className="mt-3">
      <Bar part={pledged / target.amountMinor} className="mb-1.5" />
      <p className="font-bold">
        {missing.amountMinor === 0
          ? m.fully_pledged()
          : m.still_missing({ amount: amountOf(missing) })}
      </p>
    </div>
  );
}
