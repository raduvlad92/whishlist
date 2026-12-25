import type { ReactNode } from "react";

/** For a change whose outcome never reached this browser. */
export function Uncertain({ message, children }: { message: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-md border-2 border-edge bg-surface p-4">
      <p className="font-medium">{message}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}
