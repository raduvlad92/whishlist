import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { GUEST_NAME_LENGTH } from "../../shared/commitments.ts";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { useQuestion } from "../ui/Question.tsx";
import { leaveName } from "./api.ts";

type Props = {
  receipt: Receipt;
  disabled: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  /** What else they can do that matters less, on the same line. */
  children?: ReactNode;
};

/** Lets a guest tell the organiser who a gift is from. Nobody has to, and no other guest sees it. */
export function GuestName({ receipt, disabled, onChanged, onOutdated, children }: Props) {
  const { guestName } = receipt;
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const text = useId();

  async function save(name: string | null) {
    setProblem(null);
    if (name === guestName) return close();
    setBusy(true);
    const result = await leaveName(receipt.id, { name });
    setBusy(false);
    if (result.ok) {
      onChanged(result.data.receipt);
      return close();
    }
    // The gift is not theirs any more, and the card is about to say so.
    if (result.code === "unavailable") return onOutdated();
    setProblem(result.code === "too_many" ? m.too_many() : m.save_failed());
  }

  if (asking) {
    return (
      <NameForm
        name={guestName}
        busy={busy}
        problem={problem}
        onSave={(name) => void save(name)}
        onCancel={() => {
          setProblem(null);
          close();
        }}
      />
    );
  }
  return (
    <div className="mt-1">
      {guestName && (
        <p id={text} className="mt-3 wrap-anywhere">
          {m.name_left({ name: guestName })}
        </p>
      )}
      <div className="mt-1 -ml-2 flex flex-wrap gap-x-2">
        <Button
          ref={opener}
          look="quiet"
          disabled={disabled}
          aria-describedby={guestName ? text : undefined}
          onClick={ask}
        >
          {guestName ? m.name_change() : m.name_leave()}
        </Button>
        {children}
      </div>
    </div>
  );
}

type FormProps = {
  name: string | null;
  busy: boolean;
  problem: string | null;
  onSave: (name: string | null) => void;
  onCancel: () => void;
};

function NameForm({ name, busy, problem, onSave, onCancel }: FormProps) {
  const [text, setText] = useState(name ?? "");
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => form.current?.querySelector("input")?.focus(), []);
  return (
    <form
      ref={form}
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSave(text.trim() || null);
      }}
      onKeyDown={({ key }) => key === "Escape" && onCancel()}
    >
      <Field label={m.name_label()} hint={m.name_hint()}>
        {(control) => (
          <input
            {...control}
            value={text}
            maxLength={GUEST_NAME_LENGTH}
            autoComplete="name"
            enterKeyHint="done"
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {problem && (
        <p role="alert" className="mt-3 font-medium">
          {problem}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" look="secondary" busy={busy}>
          <Words isBusy={busy} busy={m.saving()}>{m.save()}</Words>
        </Button>
        <Button look="plain" className="-ml-2" busy={busy} onClick={onCancel}>
          {m.cancel()}
        </Button>
        {name && (
          <Button look="plain" className="-ml-2" busy={busy} onClick={() => onSave(null)}>
            {m.name_remove()}
          </Button>
        )}
      </div>
    </form>
  );
}
