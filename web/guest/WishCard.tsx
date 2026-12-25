import { useState } from "react";
import type { GuestWish, Receipt, ReserveRequest } from "../../shared/contracts.ts";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { reserve } from "./api.ts";
import { Button } from "./Button.tsx";
import { Card, Uncertain } from "./Card.tsx";
import { Commitment } from "./Commitment.tsx";
import { useWrite } from "./useWrite.ts";

type Props = {
  publicId: string;
  wish: GuestWish;
  /** Choosing is off while we cannot tell whether the gift is still free. */
  disabled: boolean;
  onReceipt: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

export function WishCard({ publicId, wish, disabled, onReceipt, onOutdated, announce }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const [answers, setAnswers] = useState(0);
  const answered = (message: string) => {
    announce(message);
    setAnswers((count) => count + 1);
  };

  const { pending, start, retry, forget } = useWrite(
    (request: ReserveRequest) => reserve(request),
    async (result) => {
      if (result.ok) {
        const { receipt } = result.data;
        onReceipt(receipt);
        // A late retry can find that the gift was released in another tab in the meantime.
        const reserved = receipt.state !== "released";
        return answered(
          reserved ? m.reserved_announcement({ option: receipt.optionLabel }) : m.released(),
        );
      }
      if (result.code === "temporary") return answered(m.uncertain());
      if (result.code !== "too_many") await onOutdated();
      if (result.code === "already_yours") return answered(m.reserved_title());
      const message = refusal(result.code);
      setProblem(message);
      answered(message);
    },
  );

  const uncertain = pending?.phase === "uncertain" && wish.status !== "mine";
  return (
    <Card title={wish.title} note={wish.note} answers={answers}>
      {wish.status === "mine" && (
        <Commitment
          receipt={wish.receipt}
          disabled={disabled}
          onChanged={(receipt) => {
            // The page may have learned by itself how an uncertain reservation ended.
            forget();
            onReceipt(receipt);
          }}
          onOutdated={onOutdated}
          onAnswer={answered}
        />
      )}
      {wish.status === "covered" && !uncertain && (
        <p className="mt-4 font-medium">{m.covered()}</p>
      )}
      {problem && wish.status !== "mine" && <p className="mt-2 text-muted">{problem}</p>}
      {uncertain && (
        <Uncertain message={m.uncertain()}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      )}

      {wish.status === "available" && !uncertain && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {wish.options.map((option) => (
            <li key={option.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-32 flex-1">
                <p className="font-medium">{option.label}</p>
                {option.price && (
                  <p className="text-muted">{formatPrice(option.price, getLocale())}</p>
                )}
              </div>
              <Button
                aria-label={m.choose_option({ option: option.label })}
                disabled={disabled || pending !== null}
                onClick={() => {
                  setProblem(null);
                  void start({ publicId, wishId: wish.id, optionId: option.id, view: wish.view });
                }}
              >
                {pending?.request.optionId === option.id ? m.choosing() : m.choose()}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function refusal(code: string): string {
  if (code === "already_reserved") return m.just_taken();
  return code === "too_many" ? m.too_many() : m.just_changed();
}
