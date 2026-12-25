import type { ReactNode } from "react";
import type { Kind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Icon } from "./Icon.tsx";
import { kindIcon, kindText } from "./words.ts";

/** Says before the name of an idea how to read it. Most ideas need nothing said. */
export function Labels({ kind, mostWanted }: { kind: Kind; mostWanted: boolean }) {
  const type = kindText(kind);
  if (!type && !mostWanted) return null;
  return (
    <div className="mb-1 flex flex-wrap gap-x-4 text-sm font-semibold text-muted">
      {mostWanted && (
        <p className="flex items-center gap-1 text-accent">
          <Icon name="star" className="size-4" />
          {m.most_wanted()}
        </p>
      )}
      {type && (
        <p className="flex items-center gap-1">
          <Icon name={kindIcon[kind]} className="size-4" />
          {type}
        </p>
      )}
    </div>
  );
}

/** Looks like a tag on a string, so that it can't be mistaken for a button. */
export function PriceTag({ children }: { children: ReactNode }) {
  return (
    <p className="price-tag w-fit bg-tag py-0.5 pr-3 pl-6 text-lg font-extrabold whitespace-nowrap">
      {children}
    </p>
  );
}
