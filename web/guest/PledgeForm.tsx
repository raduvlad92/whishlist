import { useLayoutEffect, useRef, useState } from "react";
import { amountText, type Currency, parseAmount, type Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Button } from "../ui/Button.tsx";
import { regionalLocale } from "../ui/language.ts";
import { amountOf } from "../ui/words.ts";

type Props = {
  currency: Currency;
  /** What this guest pledged before. */
  current?: Price;
  /** The highest amount that is possible. Null if only the server can tell. */
  most: Price | null;
  hint?: string;
  /** What to call the button that sends it. */
  action: string;
  busy: boolean;
  onPledge: (amountMinor: number) => void;
  onCancel: () => void;
};

/** Asks how much. It takes the place of the button that opened it. */
export function PledgeForm({ currency, current, most, hint, action, busy, ...props }: Props) {
  const [text, setText] = useState(() => (current ? amountText(current, regionalLocale()) : ""));
  const [attempts, setAttempts] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  // At first, and again whenever the amount has to be corrected.
  useLayoutEffect(() => form.current?.querySelector("input")?.focus(), [attempts]);

  const amountMinor = parseAmount(text);
  const problem = () => {
    if (!text.trim()) return m.amount_missing();
    if (amountMinor === null) return m.amount_unclear();
    const isTooMuch = most !== null && amountMinor > most.amountMinor;
    return isTooMuch ? m.pledge_up_to({ amount: amountOf(most) }) : undefined;
  };
  return (
    <form
      ref={form}
      noValidate
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (amountMinor !== null && !problem()) props.onPledge(amountMinor);
        else setAttempts((count) => count + 1);
      }}
      onKeyDown={({ key }) => key === "Escape" && props.onCancel()}
    >
      <AmountField
        label={m.pledge_amount({ currency })}
        hint={hint}
        error={attempts > 0 ? problem() : undefined}
        value={text}
        onChange={setText}
      />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? m.saving() : action}
        </Button>
        <Button look="secondary" disabled={busy} onClick={props.onCancel}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}
