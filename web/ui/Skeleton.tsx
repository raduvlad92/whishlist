/** What a line of text leaves room for. */
const Line = ({ className }: { className: string }) => (
  <span className={`block h-4 rounded-xs bg-line ${className}`} />
);

type Props = { count: number; className: string; hasPicture?: boolean };

/**
 * Where cards are about to be, so that the page already has its shape. It stands still, because only
 * the wrapping of a gift moves. Always beside words that say what is going on.
 */
export function EmptyCards({ count, className, hasPicture = false }: Props) {
  return (
    <div aria-hidden className={className}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-md bg-surface p-5 shadow-sheet">
          {hasPicture && <span className="mb-4 block h-40 rounded-sm bg-tint sm:h-48" />}
          <Line className="w-3/5" />
          <Line className="mt-3 w-2/5 opacity-60" />
        </div>
      ))}
    </div>
  );
}
