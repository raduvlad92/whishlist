import { useState } from "react";
import type { GuestWish, OptionView, Receipt, ReserveRequest } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { reserve } from "./api.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Options } from "../ui/Options.tsx";
import { chooseText } from "../ui/words.ts";
import { BeforeYouGo } from "./BeforeYouGo.tsx";
import { announcement, Commitment } from "./Commitment.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { wordsFor } from "./words.ts";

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
  const words = wordsFor(wish.kind);
  const [problem, setProblem] = useState<string | null>(null);
  const [answers, setAnswers] = useState(0);
  const returnToTitle = () => setAnswers((count) => count + 1);
  const answered = (message: string) => {
    announce(message);
    returnToTitle();
  };
  /** ID of the shop link that made us ask about reserving. We ask once per gift. */
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);

  const { pending, start, retry, forget } = useWrite(
    (request: ReserveRequest) => reserve(request),
    async (result) => {
      setLeavingFor(null);
      if (result.ok) {
        const { receipt } = result.data;
        onReceipt(receipt);
        return answered(announcement(receipt));
      }
      if (result.code === "temporary") return answered(words.uncertain);
      if (result.code !== "too_many") await onOutdated();
      if (result.code === "already_yours") return answered(m.reserved_title());
      const message = refusal(result.code);
      setProblem(message);
      answered(message);
    },
  );

  const uncertain = pending?.phase === "uncertain" && wish.status !== "mine";
  const busy = disabled || pending !== null;
  const choose = (option: OptionView) => {
    setProblem(null);
    void start({ publicId, wishId: wish.id, optionId: option.id, view: wish.view });
  };
  const nameOf = (option: OptionView) => option.label || wish.title;
  // Looked up each time, because the organiser may change or remove it meanwhile.
  const [leaving] = wish.options.flatMap((option) =>
    option.offers.filter(({ id }) => id === leavingFor).map((offer) => ({ option, offer })),
  );
  return (
    <Card idea={wish} look={lookOf(wish, uncertain)} answers={answers}>
      {wish.status === "mine" && (
        <Commitment
          receipt={wish.receipt}
          offers={wish.options.find(({ id }) => id === wish.receipt.optionId)?.offers}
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
        <p className="text-muted">{m.covered()}</p>
      )}
      {problem && wish.status !== "mine" && <p className="mt-2 font-medium">{problem}</p>}
      {uncertain && (
        <Uncertain message={words.uncertain}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      )}

      {wish.status === "available" &&
        !uncertain &&
        (leaving ? (
          <BeforeYouGo
            kind={wish.kind}
            name={nameOf(leaving.option)}
            offer={leaving.offer}
            busy={busy}
            onReserve={() => choose(leaving.option)}
            onLeave={() => {
              setLeavingFor(null);
              returnToTitle();
            }}
          />
        ) : (
          <Options
            kind={wish.kind}
            options={wish.options}
            action={(option, look) => (
              <Button
                look={look}
                aria-label={m.choose_option({
                  action: chooseText(wish.kind),
                  option: nameOf(option),
                })}
                disabled={busy}
                onClick={() => choose(option)}
              >
                {pending?.request.optionId === option.id ? m.choosing() : chooseText(wish.kind)}
              </Button>
            )}
            onVisit={(offer, event) => {
              if (asked || busy) return;
              event.preventDefault();
              setAsked(true);
              setLeavingFor(offer.id);
            }}
          />
        ))}
    </Card>
  );
}

/** As long as they may have it themselves, nobody else has it for sure. */
function lookOf({ status }: GuestWish, isUncertain: boolean) {
  if (status === "available" || (status === "covered" && isUncertain)) return "open";
  return status;
}

function refusal(code: string): string {
  if (code === "already_reserved") return m.just_taken();
  return code === "too_many" ? m.too_many() : m.just_changed();
}
