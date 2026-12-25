import { useEffect, useId, useRef, useState } from "react";
import type { GuestWish, OptionView, Receipt } from "../../shared/contracts.ts";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { reserve } from "./api.ts";
import { Button } from "./Button.tsx";

type Attempt = { option: OptionView; view: string; requestKey: string };

type Props = {
  publicId: string;
  wish: GuestWish;
  /** Choosing is off while we cannot tell whether the gift is still free. */
  disabled: boolean;
  onReserved: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

export function WishCard({ publicId, wish, disabled, onReserved, onOutdated, announce }: Props) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [phase, setPhase] = useState<"idle" | "sending" | "uncertain">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [settled, setSettled] = useState(0);

  // The button that was pressed is gone once an attempt settles. Without this, keyboard and
  // screen reader users would be thrown back to the top of the page.
  useEffect(() => {
    if (settled > 0) heading.current?.focus();
  }, [settled]);

  async function send(next: Attempt) {
    setAttempt(next);
    setPhase("sending");
    setProblem(null);
    const result = await reserve({
      publicId,
      wishId: wish.id,
      optionId: next.option.id,
      view: next.view,
      requestKey: next.requestKey,
    });

    if (!result.ok && result.code === "temporary") {
      setPhase("uncertain");
      announce(m.uncertain());
      return;
    }
    if (result.ok) {
      onReserved(result.data.receipt);
      announce(m.reserved_announcement({ option: next.option.label }));
    } else {
      await onOutdated();
      if (result.code !== "already_yours") {
        const message = result.code === "already_reserved" ? m.just_taken() : m.just_changed();
        setProblem(message);
        announce(message);
      }
    }
    setPhase("idle");
    setSettled((count) => count + 1);
  }

  const available = wish.status === "available";
  return (
    <article aria-labelledby={headingId} className="rounded-2xl border border-line bg-surface p-5">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-xl font-semibold text-balance">
        {wish.title}
      </h2>
      {wish.note && <p className="mt-1 text-muted">{wish.note}</p>}

      {wish.status === "mine" && (
        <div className="mt-4 rounded-xl bg-accent-soft p-4">
          <p className="font-semibold">{m.reserved_title()}</p>
          <p className="mt-1">
            {wish.receipt.optionLabel}
            {wish.receipt.price && ` · ${formatPrice(wish.receipt.price, getLocale())}`}
          </p>
          <p className="mt-1">{m.reserved_next_step()}</p>
        </div>
      )}

      {wish.status === "covered" && phase !== "uncertain" && (
        <p className="mt-4 font-medium">{m.covered()}</p>
      )}
      {problem && wish.status !== "mine" && <p className="mt-2 text-muted">{problem}</p>}

      {phase === "uncertain" && wish.status !== "mine" && attempt && (
        <div className="mt-4 rounded-xl border border-line p-4">
          <p className="font-medium">{m.uncertain()}</p>
          {/* Sends the same request key, so this can only confirm the first try or complete it. */}
          <Button className="mt-3" onClick={() => send(attempt)}>
            {m.check_again()}
          </Button>
        </div>
      )}

      {available && phase !== "uncertain" && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {wish.options.map((option) => {
            const sending = phase === "sending" && attempt?.option.id === option.id;
            return (
              <li key={option.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-32 flex-1">
                  <p className="font-medium">{option.label}</p>
                  {option.price && (
                    <p className="text-muted">{formatPrice(option.price, getLocale())}</p>
                  )}
                </div>
                <Button
                  aria-label={m.choose_option({ option: option.label })}
                  disabled={disabled || phase === "sending"}
                  onClick={() =>
                    send({ option, view: wish.view, requestKey: crypto.randomUUID() })
                  }
                >
                  {sending ? m.choosing() : m.choose()}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
