/** How much of something is done, as a ribbon. Always beside words that say the same. */
export function Bar({ part, className }: { part: number; className: string }) {
  return (
    <div aria-hidden className={`border-2 border-dashed border-edge ${className}`}>
      <div className="only-colour h-3.5 bg-ribbon" style={{ width: `${100 * part}%` }} />
    </div>
  );
}
