import { type ReactNode, useEffect, useId, useRef } from "react";

type Props = {
  title: string;
  note?: string | null;
  /** Goes up after each answer from the server, which moves focus to the title. */
  answers?: number;
  children: ReactNode;
};

/**
 * One gift. The button someone pressed is often gone once the answer arrives, and without a new
 * place for focus, keyboard and screen reader users would be thrown back to the top of the page.
 */
export function Card({ title, note, answers = 0, children }: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (answers > 0) heading.current?.focus();
  }, [answers]);

  return (
    <article aria-labelledby={headingId} className="rounded-2xl border border-line bg-surface p-5">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-xl font-semibold text-balance">
        {title}
      </h2>
      {note && <p className="mt-1 text-muted">{note}</p>}
      {children}
    </article>
  );
}

export function Uncertain({ message, children }: { message: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-xl border border-line p-4">
      <p className="font-medium">{message}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}
