import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { MostWanted } from "./MostWanted.tsx";

type Props = {
  title: string;
  note?: string | null;
  mostWanted?: boolean;
  /** Goes up after each answer from the server, which moves focus to the title. */
  answers?: number;
  level?: 2 | 3;
  children: ReactNode;
};

/**
 * One gift. The button someone pressed is often gone once the answer arrives, and without a new
 * place for focus, keyboard and screen reader users would be thrown back to the top of the page.
 */
export function Card({ title, note, mostWanted, answers = 0, level = 2, children }: Props) {
  const headingId = useId();
  const Heading = `h${level}` as const;
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (answers > 0) heading.current?.focus();
  }, [answers]);

  return (
    <article aria-labelledby={headingId} className="rounded-2xl border border-line bg-surface p-5">
      <Heading
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="font-display text-xl font-semibold text-balance"
      >
        {title}
      </Heading>
      {mostWanted && <MostWanted />}
      {note && <p className="mt-1 whitespace-pre-line text-muted">{note}</p>}
      {children}
    </article>
  );
}
