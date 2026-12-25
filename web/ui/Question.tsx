import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { m } from "../paraglide/messages.js";
import { Button } from "./Button.tsx";

/** Asking before doing something. Give `opener` to the button that starts it. */
export function useQuestion() {
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return {
    asking,
    opener,
    ask: () => setAsking(true),
    /** Ends the question and puts focus back where it was before. */
    close: () => {
      flushSync(() => setAsking(false));
      opener.current?.focus();
    },
  };
}

type AskProps = {
  question: string;
  consequence?: string | undefined;
  /** Takes the question back, also with the Escape key. */
  onCancel: () => void;
  /** The possible answers. */
  children: ReactNode;
};

/**
 * A question that takes the place of whatever was pressed. Focus goes to its text and not to an
 * answer, because an Enter key held a moment too long would give that answer straight away.
 */
export function Ask({ question, consequence, onCancel, children }: AskProps) {
  const text = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => text.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={question}
      className="mt-4"
      onKeyDown={({ key }) => key === "Escape" && onCancel()}
    >
      <p ref={text} tabIndex={-1} className="text-lg font-bold">
        {question}
      </p>
      {consequence && <p className="mt-1 text-muted">{consequence}</p>}
      <div className="mt-3 flex flex-wrap gap-3">{children}</div>
    </div>
  );
}

type Props = Omit<AskProps, "children" | "onCancel"> & {
  yes: string;
  no?: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
};

export function Question({ yes, no = m.keep_it(), busy, onYes, onNo, ...ask }: Props) {
  return (
    <Ask {...ask} onCancel={onNo}>
      <Button disabled={busy} onClick={onYes}>
        {yes}
      </Button>
      <Button look="secondary" disabled={busy} onClick={onNo}>
        {no}
      </Button>
    </Ask>
  );
}
