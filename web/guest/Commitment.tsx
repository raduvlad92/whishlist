import { useState } from "react";
import { type CommitmentAction, isHeld } from "../../shared/commitments.ts";
import type { ChangeRequest, OfferView, Receipt } from "../../shared/contracts.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { changeReceipt } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { amountOf, priceText, seenText } from "../ui/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { PriceTag } from "../ui/Labels.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { ShopLink, Shops } from "../ui/Shops.tsx";
import { GuestName } from "./GuestName.tsx";
import { OwnPledge } from "./OwnPledge.tsx";
import { useAnnouncement } from "./reading.ts";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { WayBack } from "./WayBack.tsx";
import { wordsFor } from "./words.ts";

export type OwnProps = {
  receipt: Receipt;
  disabled?: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  /** Called after every answer, with something for screen readers to say. */
  onAnswer: (announcement: string) => void;
};

type Props = OwnProps & {
  /** Where to buy it now. Away from the list, we know only where it was when they chose it. */
  offers?: OfferView[] | undefined;
};

/** Something this guest has taken on, and what they can do with it. */
export function Commitment({ offers, ...props }: Props) {
  const { state, pledge } = props.receipt;
  if (state === "released") {
    return <p className="mt-3 font-medium">{pledge ? m.unpledged() : m.released()}</p>;
  }
  if (state === "cancelled") return <Cancelled {...props} />;
  return pledge ? <OwnPledge pledge={pledge} {...props} /> : <OwnGift offers={offers} {...props} />;
}

/** Sends changes to a gift, and says what became of them. */
function useChange({ receipt, onChanged, onOutdated, onAnswer }: OwnProps, onSettled?: () => void) {
  const announcement = useAnnouncement();
  const [problem, setProblem] = useState<string | null>(null);
  const { pending, start, retry } = useWrite(
    (request: ChangeRequest) => changeReceipt(receipt.id, request),
    async (result) => {
      onSettled?.();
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
  return { problem, pending, change, retry };
}

/** The organiser ended it. It stays until the guest has seen that, wherever they look first. */
function Cancelled(props: OwnProps) {
  const { receipt, disabled = false } = props;
  const { problem, pending, change, retry } = useChange(props);
  const isUncertain = pending?.phase === "uncertain";
  return (
    <div className="mt-3">
      <p>{receipt.pledge ? m.cancelled_pledge_body() : m.cancelled_body()}</p>
      {problem && <p className="mt-3 font-medium">{problem}</p>}
      {isUncertain && <p className="mt-3 font-medium">{m.change_uncertain()}</p>}
      {!receipt.readOnly && (
        <Button
          look="secondary"
          className="mt-3"
          disabled={disabled}
          busy={pending?.phase === "sending"}
          onClick={() => (isUncertain ? void retry() : change("release"))}
        >
          {isUncertain ? m.check_again() : m.got_it()}
        </Button>
      )}
    </div>
  );
}

function OwnGift({ offers, ...props }: Props) {
  const { receipt, disabled = false } = props;
  const { asking, opener, ask, close } = useQuestion();
  const { problem, pending, change, retry } = useChange(props, () => {
    if (asking) close();
  });

  const words = wordsFor(receipt.kind);
  const bought = receipt.state === "bought";
  const busy = disabled || pending !== null;
  const canChange = !asking && pending?.phase !== "uncertain";
  // Nobody should buy something that was withdrawn before asking the organiser.
  const shops = bought || receipt.withdrawn ? [] : (offers ?? receipt.offers);
  const goTo = shops.length === 1 ? shops[0] : undefined;
  // The price is the one they agreed to, and so is its date.
  const [agreed] = receipt.offers.length === 1 ? receipt.offers : [];
  const seenAt = !bought && receipt.price && !agreed?.price && agreed?.seenAt;
  return (
    <div className="mt-3">
      {receipt.price && <PriceTag>{priceText(receipt.kind, receipt.price)}</PriceTag>}
      {seenAt && <p className="mt-1.5 text-sm text-muted">{seenText(seenAt)}</p>}
      <p className="mt-3">{nextStep(receipt)}</p>
      {!goTo && <Shops kind={receipt.kind} offers={shops} />}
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
        !bought && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
            {goTo && (
              <ShopLink href={goTo.url} className={buttonStyle()}>
                {m.go_to({ place: shopHost(goTo.url) })}
              </ShopLink>
            )}
            <Button
              look={goTo ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => change("confirm")}
            >
              {words.confirm}
            </Button>
          </div>
        )
      )}
      {!receipt.readOnly && (
        <GuestName {...props} disabled={busy}>
          {canChange &&
            (bought ? (
              <Button look="plain" disabled={busy} onClick={() => change("undo")}>
                {words.undo}
              </Button>
            ) : (
              <Button ref={opener} look="plain" disabled={busy} onClick={ask}>
                {m.release()}
              </Button>
            ))}
        </GuestName>
      )}
      <WayBack {...props} />
    </div>
  );
}

/** The first thing to know about a gift of your own. */
export function Progress({ receipt }: { receipt: Receipt }) {
  const { kind, state, pledge } = receipt;
  if (state === "released") return null;
  if (state === "cancelled") {
    return (
      <p className="mb-1.5 flex items-center gap-2 font-extrabold text-muted">
        <Icon name="close" />
        {pledge
          ? m.cancelled_pledge_title({ amount: amountOf(pledge.amount) })
          : m.cancelled_title()}
      </p>
    );
  }
  const reserved = pledge
    ? m.pledged_title({ amount: amountOf(pledge.amount) })
    : m.reserved_title();
  return (
    <p className="mb-1.5 flex items-center gap-2 font-extrabold text-accent">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
        <Icon name="check" className="size-4" />
      </span>
      {state === "bought" ? wordsFor(kind).done : reserved}
    </p>
  );
}

/** The idea as it was when this guest chose it. */
export const ideaOf = ({ wishTitle, optionLabel, kind, terms }: Receipt) => ({
  title: wishTitle,
  kind,
  terms,
  options: [{ label: optionLabel }],
});

/** What was cancelled is not wrapped any more. */
export const lookOf = ({ state }: Receipt) => (isHeld(state) ? "mine" : "open");

function nextStep({ kind, state, withdrawn }: Receipt): string {
  const words = wordsFor(kind);
  if (state === "bought") return withdrawn ? words.withdrawnDone : m.bought_next_step();
  return withdrawn ? words.withdrawn : words.nextStep;
}
