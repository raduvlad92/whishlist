import { m } from "../paraglide/messages.js";
import { Bar } from "./Bar.tsx";
import { Dot } from "./Parcel.tsx";

/** With more ideas than this, a row of parcels is no longer something to take in at a glance. */
const COUNTABLE = 12;

type Props = {
  covered: number;
  total: number;
  /** What to say once nothing is left. */
  complete: string;
};

/** How far a list has come: a wrapped parcel for everything that somebody has. */
export function Coverage({ covered, total, complete }: Props) {
  const isCountable = total <= COUNTABLE;
  return (
    <>
      {isCountable && (
        <div
          aria-hidden
          className="mb-1.5 grid auto-cols-[minmax(0,1.75rem)] grid-flow-col gap-1.5"
        >
          {Array.from({ length: total }, (_, index) =>
            index < covered ? (
              <Dot key={index} />
            ) : (
              <span
                key={index}
                className="aspect-square rounded-xs border-2 border-dashed border-edge"
              />
            ),
          )}
        </div>
      )}
      {/* An empty bar would look like something that is still loading. */}
      {!isCountable && covered > 0 && <Bar part={covered / total} className="mt-1 mb-2" />}
      <p className="text-lg font-bold">
        {covered === total ? complete : m.still_free({ free: total - covered, total })}
      </p>
    </>
  );
}
