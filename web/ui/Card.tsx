import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import type { OptionView } from "../../shared/contracts.ts";
import type { PublicKind, Term } from "../../shared/kinds.ts";
import type { PictureSize } from "../../shared/pictures.ts";
import { Icon } from "./Icon.tsx";
import { Labels } from "./Labels.tsx";
import { Parcel, Wrapping } from "./Parcel.tsx";
import { Terms } from "./Terms.tsx";
import { kindIcon } from "./words.ts";

export type Beside = {
  /** Then the type of an idea without one fills its place, so that the names stay in line. */
  hasPicture: boolean;
  /** Many options make that card long. Then the picture of this one fills what would stay empty. */
  isLong: boolean;
};

type Props = {
  idea: {
    title: string;
    kind: PublicKind;
    note?: string | null;
    mostWanted?: boolean;
    terms: Term[];
    options: Pick<OptionView, "label">[];
  };
  /** Large above an idea that is free, and small beside what you chose. */
  picture?: ((size: PictureSize) => ReactNode) | undefined;
  /** Wrapped means that somebody has it. Then nobody needs to know the details any more. */
  look?: "open" | "covered" | "mine";
  /** The card in the same line, if there is room for two. */
  beside?: Beside | undefined;
  /** Below which heading of the page it stands. */
  level?: 2 | 3;
  /** How far a gift of your own has come. */
  status?: ReactNode;
  /** Goes up after each answer from the server, which moves focus to the title. */
  answers?: number;
  children?: ReactNode;
};

const STAGE = "h-56 shrink-0 sm:h-64";

/**
 * One gift. The button someone pressed is often gone once the answer arrives, and without a new
 * place for focus, keyboard and screen reader users would be thrown back to the top of the page.
 */
export function Card({ idea, picture, look = "open", level = 3, ...props }: Props) {
  const { beside, status, answers = 0, children } = props;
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
  const isStretched = beside?.isLong && options.length < 2 && (picture || beside.hasPicture);
  const stage = `${STAGE} ${isStretched ? "xl:h-0 xl:min-h-64 xl:grow" : ""}`;
  const [only] = options;
  return (
    <article
      aria-labelledby={headingId}
      data-mine={isMine || undefined}
      className={`flex h-full flex-col overflow-hidden rounded-md shadow-sheet ${isMine ? "bg-mine" : "bg-surface"}`}
    >
      {isMine ? (
        <Wrapping isNew={answers > 0} />
      ) : picture ? (
        // As high for every picture, so that two cards side by side line up.
        <div className={`flex items-center justify-center px-4 pt-4 empty:hidden ${stage}`}>
          {picture("large")}
        </div>
      ) : (
        beside?.hasPicture && (
          <div className={`hidden place-items-center bg-tint text-accent xl:grid ${stage}`}>
            <Icon name={kindIcon[kind]} className="size-16 stroke-[1.25]" />
          </div>
        )
      )}
      <div className={`flex flex-col px-5 py-4 ${isStretched ? "max-xl:grow" : "grow"}`}>
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            {status ?? <Labels kind={kind} mostWanted={mostWanted} />}
            {name("text-xl")}
            {/* With several options, each has a line of its own below. */}
            {only?.label && options.length === 1 && (
              <p className="mt-0.5 font-medium wrap-anywhere">{only.label}</p>
            )}
            {note && <p className="mt-1 whitespace-pre-line text-muted wrap-anywhere">{note}</p>}
          </div>
          {isMine && picture?.("small")}
        </div>
        <Terms terms={terms} />
        {children}
      </div>
    </article>
  );
}
