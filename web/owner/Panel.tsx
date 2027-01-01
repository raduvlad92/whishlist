import type { ReactNode } from "react";

/**
 * Things to do that are rarely needed, as rows with a sign each. A question takes the place of its
 * row, and a notice stays below it.
 */
export function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet *:has-[[role=alert]]:p-4 *:has-[[role=group]]:p-4 *:has-[[role=group]]:pt-0">
      {children}
    </div>
  );
}
