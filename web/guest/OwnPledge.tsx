import { useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Goal } from "../ui/Goal.tsx";
import { PriceTag } from "../ui/Labels.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { priceText } from "../ui/words.ts";
import { adjustPledge, changeReceipt } from "./api.ts";
import type { OwnProps } from "./Commitment.tsx";
import { GuestName } from "./GuestName.tsx";
import { PledgeForm } from "./PledgeForm.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { WayBack } from "./WayBack.tsx";
import { announcement } from "./words.ts";

/** Null takes the pledge back. */
type Change = { amountMinor: number | null; revision: number; requestKey: string };

type Props = OwnProps & { pledge: NonNullable<Receipt["pledge"]> };

/** What this guest pledged, and how to change it. It has no "paid", because we can't know that. */
export function OwnPledge({ receipt, pledge, disabled = false, ...props }: Props) {
  const { onChanged, onOutdated, onAnswer } = props;
  const { amount, progress } = pledge;
  const changing = useQuestion();
  const leaving = useQuestion();
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, start, retry } = useWrite(
    ({ amountMinor, ...request }: Change) =>
      amountMinor === null
        ? changeReceipt(receipt.id, { action: "release", ...request })
        : adjustPledge(receipt.id, { amountMinor, ...request }),
    async (result) => {
      const isTooMuch = !result.ok && result.code === "too_much";
      if (leaving.asking) leaving.close();
      // Whoever asked for too much needs the form again, which then says what is possible.
      if (changing.asking && !isTooMuch) changing.close();
      if (result.ok) {
        onChanged(result.data.receipt);
        return onAnswer(announcement(result.data.receipt));
      }
      if (result.code === "temporary") return onAnswer(m.change_uncertain());
      const message = isTooMuch
        ? m.pledge_too_much()
        : result.code === "too_many"
          ? m.too_many()
          : m.receipt_changed();
      setProblem(message);
      if (result.code !== "too_many") await onOutdated();
      onAnswer(message);
    },
  );
  const change = (amountMinor: number | null) => {
    setProblem(null);
    void start({ amountMinor, revision: receipt.revision });
  };

  const busy = disabled || pending !== null;
  const canLeave = !changing.asking && !leaving.asking && pending?.phase !== "uncertain";
  const target = progress?.target ?? receipt.price;
  // Without the list they can only lower it, or take it back.
  const more = receipt.withdrawn || !progress ? 0 : progress.missing.amountMinor;
  const most = { ...amount, amountMinor: amount.amountMinor + more };
  return (
    <div className="mt-3">
      {target && <PriceTag>{priceText(receipt.kind, target)}</PriceTag>}
      {progress && <Goal progress={progress} />}
      <p className="mt-3">{receipt.withdrawn ? m.withdrawn_contribution() : m.no_money_moves()}</p>
      {problem && <p className="mt-3 font-medium">{problem}</p>}

      {receipt.readOnly ? (
        <p className="mt-3">{m.read_only()}</p>
      ) : pending?.phase === "uncertain" ? (
        <Uncertain message={m.change_uncertain()}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      ) : changing.asking ? (
        <PledgeForm
          currency={amount.currency}
          current={amount}
          most={most}
          action={m.save()}
          busy={busy}
          onPledge={change}
          onCancel={changing.close}
        />
      ) : leaving.asking ? (
        <Question
          question={m.unpledge_question()}
          yes={m.unpledge_yes()}
          no={m.unpledge_no()}
          busy={busy}
          onYes={() => change(null)}
          onNo={leaving.close}
        />
      ) : (
        <Button
          ref={changing.opener}
          look="secondary"
          className="mt-3"
          disabled={busy}
          onClick={changing.ask}
        >
          {m.change_amount()}
        </Button>
      )}
      {!receipt.readOnly && (
        <GuestName receipt={receipt} disabled={busy} {...{ onChanged, onOutdated }}>
          {canLeave && (
            <Button ref={leaving.opener} look="plain" disabled={busy} onClick={leaving.ask}>
              {m.release()}
            </Button>
          )}
        </GuestName>
      )}
      <WayBack receipt={receipt} {...{ onChanged, onOutdated }} />
    </div>
  );
}
