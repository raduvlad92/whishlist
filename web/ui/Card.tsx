import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import type { OptionView } from "../../shared/contracts.ts";
import type { PublicKind, Term } from "../../shared/kinds.ts";
import type { PictureSize } from "../../shared/pictures.ts";
import { Icon } from "./Icon.tsx";
import { Labels } from "./Labels.tsx";
import { Parcel, Wrapping } from "./Parcel.tsx";
import { Terms } from "./Terms.tsx";
import { kindIcon } from "./words.ts";

type Props = {
  idea: {
    title: string;
    kind: PublicKind;
    note?: string | null;
    mostWanted?: boolean;
    terms: Term[];
    options: Pick<OptionView, "label">[];
  };
  /** Beside the name, so that several gifts fit on the screen of a phone. */
  picture?: ((size: PictureSize) => ReactNode) | undefined;
  /** Others on the page have pictures. Then the type of this one fills the place of one. */
  isBesidePictures?: boolean;
  /** Wrapped means that somebody has it. Then nobody needs to know the details any more. */
  look?: "open" | "covered" | "mine";
  /** Below which heading of the page it stands. */
  level?: 2 | 3;
  /** How far a gift of your own has come. */
  status?: ReactNode;
  /** Goes up after each answer from the server, which moves focus to the title. */
  answers?: number;
  children?: ReactNode;
};

/**
 * One gift. The button someone pressed is often gone once the answer arrives, and without a new
 * place for focus, keyboard and screen reader users would be thrown back to the top of the page.
 */
export function Card({ idea, picture, look = "open", level = 3, ...props }: Props) {
  const { isBesidePictures = false, status, answers = 0, children } = props;
  const { title, kind, note, mostWanted = false, terms, options } = idea;
  const Heading = `h${level}` as const;
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (answers > 0) heading.current?.focus();
  }, [answers]);
  const name = (size: string) => (
    <Heading
      id={headingId}
      ref={heading}
      tabIndex={-1}
      className={`font-extrabold long-words ${size}`}
    >
      {title}
    </Heading>
  );

  if (look === "covered") {
    return (
      <article
        aria-labelledby={headingId}
        className="flex h-full items-center gap-3 rounded-md bg-surface p-3 shadow-sheet"
      >
        <Parcel className="size-11" />
        <div className="min-w-0 flex-1">
          {name("text-lg")}
          {children}
        </div>
      </article>
    );
  }
  const isMine = look === "mine";
  const hasPlace = picture || isBesidePictures;
  const [only] = options;
  return (
    <article
      aria-labelledby={headingId}
      data-mine={isMine || undefined}
      className={`flex h-full flex-col overflow-hidden rounded-md shadow-sheet ${isMine ? "bg-mine" : "bg-surface"}`}
    >
      {isMine && <Wrapping isNew={answers > 0} />}
      {/* On a phone the name comes first and its picture is beside it. With more room, the pictures
          stand in a column of their own, and so do the names. */}
      <div
        className={`grid grow grid-rows-[auto_1fr] gap-x-4 px-5 py-4 ${hasPlace ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-5 sm:pl-4" : ""}`}
      >
        <div className={`min-w-0 ${hasPlace ? "sm:col-start-2" : ""}`}>
          {status ?? <Labels kind={kind} mostWanted={mostWanted} />}
          {name("text-xl")}
          {/* With several options, each has a line of its own below. */}
          {only?.label && options.length === 1 && (
            <p className="mt-0.5 font-medium wrap-anywhere">{only.label}</p>
          )}
          {note && <p className="mt-1 whitespace-pre-line text-muted wrap-anywhere">{note}</p>}
        </div>
        {picture ? (
          <div className="flex items-start justify-end empty:hidden sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:w-40 sm:justify-center xl:w-32">
            {picture("large")}
          </div>
        ) : (
          isBesidePictures && (
            <div className="hidden size-40 place-items-center rounded-sm bg-tint text-accent sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:grid xl:size-32">
              <Icon name={kindIcon[kind]} className="size-12 stroke-[1.25]" />
            </div>
          )
        )}
        <div className={`flex min-w-0 flex-col ${hasPlace ? "col-span-2 sm:col-span-1 sm:col-start-2" : ""}`}>
          <Terms terms={terms} />
          {children}
        </div>
      </div>
    </article>
  );
}
