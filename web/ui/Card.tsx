import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import type { OptionView } from "../../shared/contracts.ts";
import type { PublicKind, Term } from "../../shared/kinds.ts";
import { Chips, PriceTag } from "./Chips.tsx";
import { Parcel, Wrapping } from "./Parcel.tsx";
import { Terms } from "./Terms.tsx";
import { priceSummary } from "./words.ts";

type Props = {
  idea: {
    title: string;
    kind: PublicKind;
    note?: string | null;
    mostWanted?: boolean;
    terms: Term[];
    options?: OptionView[];
  };
  /** Wrapped means that somebody has it. Then nobody needs to know the details any more. */
  look?: "open" | "covered" | "mine";
  /** Goes up after each answer from the server, which moves focus to the title. */
  answers?: number;
  children?: ReactNode;
};

/**
 * One gift. The button someone pressed is often gone once the answer arrives, and without a new
 * place for focus, keyboard and screen reader users would be thrown back to the top of the page.
 */
export function Card({ idea, look = "open", answers = 0, children }: Props) {
  const { title, kind, note, mostWanted = false, terms, options = [] } = idea;
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (answers > 0) heading.current?.focus();
  }, [answers]);
  const price = look === "open" && priceSummary(kind, options);
  const name = (size: string) => (
    <h3
      id={headingId}
      ref={heading}
      tabIndex={-1}
      className={`min-w-0 font-extrabold wrap-anywhere ${size}`}
    >
      {title}
    </h3>
  );

  if (look === "covered") {
    return (
      <article aria-labelledby={headingId} className="flex gap-4 rounded-md bg-surface p-4 shadow-sheet">
        <Parcel />
        <div className="min-w-0 flex-1 self-center">
          {name("text-lg")}
          {children}
        </div>
      </article>
    );
  }
  const isMine = look === "mine";
  return (
    <article
      aria-labelledby={headingId}
      className={`overflow-hidden rounded-md shadow-sheet ${isMine ? "bg-mine" : "bg-surface"}`}
    >
      {isMine && <Wrapping isNew={answers > 0} />}
      <div className="p-5">
        {!isMine && <Chips kind={kind} mostWanted={mostWanted} />}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {name("text-2xl flex-1 basis-40")}
          {price && <PriceTag>{price}</PriceTag>}
        </div>
        {note && <p className="mt-1.5 whitespace-pre-line text-muted wrap-anywhere">{note}</p>}
        <Terms terms={terms} />
        {children}
      </div>
    </article>
  );
}
