import { useState } from "react";
import { isAbove } from "../../shared/browse.ts";
import type { GuestWish, OptionView, Receipt, ReserveRequest } from "../../shared/contracts.ts";
import type { Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { reserve } from "./api.ts";
import { Button, Words } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Options } from "../ui/Options.tsx";
import { StillWanted } from "../ui/StillWanted.tsx";
import { chooseText } from "../ui/words.ts";
import { BeforeYouGo } from "./BeforeYouGo.tsx";
import { Commitment, ideaOf, lookOf, Progress } from "./Commitment.tsx";
import { pictureOf } from "./picture.tsx";
import { useAnnouncement } from "./reading.ts";
import { SinceThen } from "./SinceThen.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { wordsFor } from "./words.ts";

type Props = {
  publicId: string;
  wish: GuestWish;
  /** Options above this are left out. */
  upTo: Price | null;
  /** Somebody had it when the page opened, so nobody here was about to choose it. */
  isSettled: boolean;
  isBesidePictures: boolean;
  /** Choosing is off while we cannot tell whether the gift is still free. */
  disabled: boolean;
  /** Whether to ask about reserving before a shop opens. Only true the first time. */
  askFirst: () => boolean;
  onReceipt: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

export function WishCard({ publicId, wish, upTo, isSettled, disabled, ...props }: Props) {
  const { askFirst, isBesidePictures, onReceipt, onOutdated, announce } = props;
  const words = wordsFor(wish.kind);
  const announcement = useAnnouncement();
  const [problem, setProblem] = useState<string | null>(null);
  const [wasReleased, setWasReleased] = useState(false);
  const [answers, setAnswers] = useState(0);
  const returnToTitle = () => setAnswers((count) => count + 1);
  const answered = (message: string) => {
    announce(message);
    returnToTitle();
  };
  /** ID of the shop link that made us ask about reserving. */
  const [leavingFor, setLeavingFor] = useState<string | null>(null);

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

  if (wish.status === "mine") {
    const { receipt } = wish;
    return (
      <Card
        idea={{ ...ideaOf(receipt), note: wish.note }}
        picture={pictureOf(publicId, wish)}
      isBesidePictures={isBesidePictures}
        look={lookOf(receipt)}
        status={<Progress receipt={receipt} />}
        answers={answers}
      >
        <SinceThen receipt={receipt} wish={wish} />
        <Commitment
          receipt={receipt}
          offers={wish.options.find(({ id }) => id === receipt.optionId)?.offers}
          disabled={disabled}
          onChanged={(changed) => {
            // The page may have learned by itself how an uncertain reservation ended.
            forget();
            onReceipt(changed);
            setProblem(null);
            setWasReleased(changed.state === "released");
          }}
          onOutdated={() => {
            // In case the gift is gone, and with it the card that would have said so.
            setProblem(m.receipt_changed());
            return onOutdated();
          }}
          onAnswer={answered}
        />
      </Card>
    );
  }

  const uncertain = pending?.phase === "uncertain";
  // As long as they may have it themselves, nobody else has it for sure.
  const isCovered = wish.status === "covered" && !uncertain;
  if (isCovered && isSettled) {
    return <Card idea={wish} look="covered" />;
  }

  const busy = disabled || pending !== null;
  const choose = (option: OptionView) => {
    setProblem(null);
    setWasReleased(false);
    void start({ publicId, wishId: wish.id, optionId: option.id, view: wish.view });
  };
  const options = wish.options.filter((option) => !isAbove(option, upTo));
  const tooExpensive = wish.options.length - options.length;
  const hasChoice = wish.options.length > 1;
  // Looked up each time, because the organiser may change or remove it meanwhile.
  const [leaving] = wish.options.flatMap((option) =>
    option.offers.filter(({ id }) => id === leavingFor).map((offer) => ({ option, offer })),
  );
  const canChoose = !isCovered && !uncertain;
  const news = problem ?? (isCovered ? m.covered() : wasReleased ? m.released() : null);
  return (
    <Card
      idea={{ ...wish, options }}
      picture={pictureOf(publicId, wish)}
      isBesidePictures={isBesidePictures}
      answers={answers}
    >
      {!isCovered && wish.left !== null && <StillWanted left={wish.left} />}
      {canChoose && leaving ? (
        <BeforeYouGo
          kind={wish.kind}
          name={[wish.title, hasChoice && leaving.option.label].filter(Boolean).join(", ")}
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
          options={options}
          action={
            canChoose &&
            ((option, look) => (
              <Button
                look={look}
                aria-label={m.choose_option({
                  action: chooseText(wish.kind),
                  option: (hasChoice && option.label) || wish.title,
                })}
                disabled={busy}
                onClick={() => choose(option)}
              >
                <Words isBusy={pending?.request.optionId === option.id} busy={m.choosing()}>
                  {chooseText(wish.kind)}
                </Words>
              </Button>
            ))
          }
          onVisit={(offer, event) => {
            if (!canChoose || busy || !askFirst()) return;
            event.preventDefault();
            setLeavingFor(offer.id);
          }}
        />
      )}
      {tooExpensive > 0 && (
        <p className="mt-3 text-sm text-muted">{m.options_above({ count: tooExpensive })}</p>
      )}
      {news && <p className="mt-3 border-t border-line pt-3 font-medium">{news}</p>}
      {uncertain && (
        <Uncertain message={words.uncertain}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      )}
    </Card>
  );
}

function refusal(code: string): string {
  if (code === "already_reserved") return m.just_taken();
  return code === "too_many" ? m.too_many() : m.just_changed();
}
