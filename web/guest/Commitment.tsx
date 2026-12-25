import { useState } from "react";
import type { CommitmentAction } from "../../shared/commitments.ts";
import type { ChangeRequest, OfferView, Receipt } from "../../shared/contracts.ts";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { changeReceipt } from "./api.ts";
import { Button } from "../ui/Button.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Shops } from "../ui/Shops.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";

type Props = {
  receipt: Receipt;
  /** Where to buy it. Unknown away from the list, because the link may no longer show it. */
  offers?: OfferView[] | undefined;
  disabled?: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  /** Called after every answer, with something for screen readers to say. */
  onAnswer: (announcement: string) => void;
};

/** A gift this guest has taken on, and what they can do with it. */
export function Commitment({
  receipt,
  offers = [],
  disabled = false,
  onChanged,
  onOutdated,
  onAnswer,
}: Props) {
  const { asking, opener, ask, close } = useQuestion();
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, start, retry } = useWrite(
    (request: ChangeRequest) => changeReceipt(receipt.id, request),
    async (result) => {
      if (asking) close();
      if (result.ok) {
        onChanged(result.data.receipt);
        return onAnswer(announcement(result.data.receipt));
      }
      if (result.code === "temporary") return onAnswer(m.change_uncertain());
      const message = result.code === "too_many" ? m.too_many() : m.receipt_changed();
      setProblem(message);
      if (result.code !== "too_many") await onOutdated();
      onAnswer(message);
    },
  );
  const change = (action: CommitmentAction) => {
    setProblem(null);
    void start({ action, revision: receipt.revision });
  };

  if (receipt.state === "released") return <p className="mt-4 font-medium">{m.released()}</p>;

  const bought = receipt.state === "bought";
  const amount = receipt.price && formatPrice(receipt.price, getLocale());
  const details = [receipt.optionLabel, amount].filter(Boolean).join(" · ");
  const busy = disabled || pending !== null;
  return (
    <div className="mt-4 rounded-xl bg-mine p-4">
      <p className="font-semibold">{bought ? m.bought_title() : m.reserved_title()}</p>
      {details && <p className="mt-1">{details}</p>}
      <p className="mt-1">{nextStep(receipt)}</p>
      {!bought && <Shops offers={offers} />}
      {problem && <p className="mt-3 font-medium">{problem}</p>}

      {receipt.readOnly ? (
        <p className="mt-3">{m.read_only()}</p>
      ) : pending?.phase === "uncertain" ? (
        <Uncertain message={m.change_uncertain()}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      ) : asking ? (
        <Question
          question={m.release_question()}
          yes={m.release_yes()}
          busy={busy}
          onYes={() => change("release")}
          onNo={close}
        />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {bought ? (
            <Button look="secondary" disabled={busy} onClick={() => change("undo")}>
              {m.undo()}
            </Button>
          ) : (
            <>
              <Button disabled={busy} onClick={() => change("confirm")}>
                {m.confirm()}
              </Button>
              <Button
                ref={opener}
                look="secondary"
                disabled={busy}
                onClick={ask}
              >
                {m.release()}
              </Button>
            </>
          )}
        </div>
      )}
      {!receipt.readOnly && <p className="mt-3 text-sm text-muted">{m.same_browser()}</p>}
    </div>
  );
}

function nextStep({ state, withdrawn }: Receipt): string {
  if (state === "bought") return withdrawn ? m.withdrawn_bought() : m.bought_next_step();
  return withdrawn ? m.withdrawn() : m.reserved_next_step();
}

/** What to say after an answer from the server. */
export function announcement({ state, optionLabel, wishTitle }: Receipt): string {
  if (state === "released") return m.released();
  if (state === "bought") return m.bought_announcement();
  return m.reserved_announcement({ option: optionLabel || wishTitle });
}
