import type { ReactNode } from "react";
import type { Kind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Icon } from "./Icon.tsx";
import { kindText } from "./words.ts";

const chip = "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-sm font-bold";

/** Says before the name of an idea how to read it. Most ideas need nothing said. */
export function Chips({ kind, mostWanted }: { kind: Kind; mostWanted: boolean }) {
  const type = kindText(kind);
  if (!type && !mostWanted) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {mostWanted && (
        <p className={`${chip} bg-accent text-on-accent`}>
          <Icon name="star" className="size-3.5" />
          {m.most_wanted()}
        </p>
      )}
      {type && <p className={`${chip} bg-tint text-accent`}>{type}</p>}
    </div>
  );
}

export function PriceTag({ children }: { children: ReactNode }) {
  return (
    <p className="price-tag shrink-0 bg-tint py-1 pr-3 pl-6 text-lg font-extrabold whitespace-nowrap text-accent">
      {children}
    </p>
  );
}
