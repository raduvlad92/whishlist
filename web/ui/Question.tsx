import { useRef, useState } from "react";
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

type Props = {
  question: string;
  consequence?: string;
  yes: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
};

export function Question({ question, consequence, yes, busy, onYes, onNo }: Props) {
  return (
    <div role="group" aria-label={question} className="mt-4">
      <p className="font-medium">{question}</p>
      {consequence && <p className="mt-1 text-muted">{consequence}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button autoFocus disabled={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button look="secondary" disabled={busy} onClick={onNo}>
          {m.keep_it()}
        </Button>
      </div>
    </div>
  );
}
