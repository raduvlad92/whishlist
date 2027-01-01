import { useState } from "react";
import type { GuestWish, PledgeRequest, Progress, Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Goal } from "../ui/Goal.tsx";
import { Options } from "../ui/Options.tsx";
import { useQuestion } from "../ui/Question.tsx";
import { chooseText } from "../ui/words.ts";
import { pledge } from "./api.ts";
import { Commitment, ideaOf, lookOf, Progress as Status } from "./Commitment.tsx";
import { pictureOf } from "./picture.tsx";
import { PledgeForm } from "./PledgeForm.tsx";
import { SinceThen } from "./SinceThen.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { announcement } from "./words.ts";

type Props = {
  publicId: string;
  wish: GuestWish;
  progress: Progress;
  /** It was fully pledged when the page opened. */
  isSettled: boolean;
  isBesidePictures: boolean;
  /** Pledging is off while we cannot tell what is still missing. */
  disabled: boolean;
  onReceipt: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

/** Refusals that say more than that something is different now. */
const REFUSALS = ["too_much", "full", "too_many"] as const;
type News = (typeof REFUSALS)[number] | "unpledged" | "changed" | "elsewhere";

/** Something that everyone can have a part in. */
export function ContributionCard({
  publicId,
  wish,
  progress,
  isSettled,
  disabled,
  ...props
}: Props) {
  const { isBesidePictures, onReceipt, onOutdated, announce } = props;
  const { asking, opener, ask, close } = useQuestion();
  const [news, setNews] = useState<News | null>(null);
  const [answers, setAnswers] = useState(0);
  const answered = (message: string) => {
    announce(message);
    setAnswers((count) => count + 1);
  };

  const { pending, start, retry, forget } = useWrite(
    (request: PledgeRequest) => pledge(request),
    async (result) => {
      if (result.ok) {
        close();
        onReceipt(result.data.receipt);
        return answered(announcement(result.data.receipt));
      }
      if (result.code === "temporary") return answered(m.uncertain_pledge());
      if (result.code !== "too_many") await onOutdated();
      // Now the card shows the pledge that this browser made earlier.
      if (result.code === "already_yours") return answered(m.receipt_changed());
      const code = REFUSALS.find((refusal) => refusal === result.code) ?? "changed";
      setNews(code);
      answered(textOf[code]());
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
        status={<Status receipt={receipt} />}
        answers={answers}
      >
        <SinceThen receipt={receipt} wish={wish} />
        <Commitment
          receipt={receipt}
          disabled={disabled}
          onChanged={(changed) => {
            // The page may have learned by itself how an uncertain pledge ended.
            forget();
            onReceipt(changed);
            setNews(changed.state === "released" ? "unpledged" : null);
          }}
          onOutdated={() => {
            // In case the pledge is gone, and with it the card that would have said so.
            setNews("elsewhere");
            return onOutdated();
          }}
          onAnswer={answered}
        />
      </Card>
    );
  }

  const uncertain = pending?.phase === "uncertain";
  // As long as it may be this guest who pledged the rest, it is not just something others did.
  const isCovered = wish.status === "covered" && !uncertain;
  if (isCovered && isSettled) {
    return (
      <Card idea={wish} look="covered">
        {/* More than the heading above it says: nobody has to chip in any more. */}
        <p className="text-muted">{m.fully_pledged()}</p>
      </Card>
    );
  }

  const busy = disabled || pending !== null;
  const canPledge = !isCovered && !uncertain;
  const text = news && (news === "too_much" && isCovered ? m.pledged_meanwhile : textOf[news])();
  return (
    <Card
      idea={wish}
      picture={pictureOf(publicId, wish)}
      isBesidePictures={isBesidePictures}
      answers={answers}
    >
      <Goal progress={progress} />
      {canPledge && asking ? (
        <PledgeForm
          currency={progress.target.currency}
          most={progress.missing}
          hint={`${m.no_money_moves()} ${m.only_total_seen()}`}
          action={m.pledge()}
          busy={busy}
          onPledge={(amountMinor) => {
            setNews(null);
            void start({ publicId, wishId: wish.id, amountMinor, view: wish.view });
          }}
          onCancel={close}
        />
      ) : (
        <Options
          kind={wish.kind}
          options={wish.options}
          action={
            canPledge &&
            (() => (
              <Button
                ref={opener}
                aria-label={m.choose_option({
                  action: chooseText(wish.kind),
                  option: wish.title,
                })}
                disabled={busy}
                onClick={ask}
              >
                {chooseText(wish.kind)}
              </Button>
            ))
          }
        />
      )}
      {text && <p className="mt-3 border-t border-line pt-3 font-medium">{text}</p>}
      {uncertain && (
        <Uncertain message={m.uncertain_pledge()}>
          <Button onClick={() => void retry()}>{m.check_again()}</Button>
        </Uncertain>
      )}
    </Card>
  );
}

const textOf: Record<News, () => string> = {
  unpledged: m.unpledged,
  too_much: m.pledge_too_much,
  full: m.pledges_full,
  too_many: m.too_many,
  changed: m.just_changed,
  elsewhere: m.receipt_changed,
};
