import { useState } from "react";
import type { CommitmentAction } from "../../shared/commitments.ts";
import type { ChangeRequest, OfferView, Receipt } from "../../shared/contracts.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { changeReceipt } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { amountOf, priceText } from "../ui/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { PriceTag } from "../ui/Labels.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { ShopLink, Shops } from "../ui/Shops.tsx";
import { OwnPledge } from "./OwnPledge.tsx";
import { Uncertain } from "./Uncertain.tsx";
import { useWrite } from "./useWrite.ts";
import { WayBack } from "./WayBack.tsx";
import { announcement, wordsFor } from "./words.ts";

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
  return pledge ? <OwnPledge pledge={pledge} {...props} /> : <OwnGift offers={offers} {...props} />;
}

function OwnGift({ receipt, offers, disabled = false, onChanged, onOutdated, onAnswer }: Props) {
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

  const words = wordsFor(receipt.kind);
  const bought = receipt.state === "bought";
  const busy = disabled || pending !== null;
  // Nobody should buy something that was withdrawn before asking the organiser.
  const shops = bought || receipt.withdrawn ? [] : (offers ?? receipt.offers);
  const goTo = shops.length === 1 ? shops[0] : undefined;
  return (
    <div className="mt-3">
      {receipt.price && <PriceTag>{priceText(receipt.kind, receipt.price)}</PriceTag>}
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
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          {goTo && (
            <ShopLink href={goTo.url} className={buttonStyle()}>
              {m.go_to({ place: shopHost(goTo.url) })}
            </ShopLink>
          )}
          {bought ? (
            <Button look="plain" className="-ml-2" disabled={busy} onClick={() => change("undo")}>
              {words.undo}
            </Button>
          ) : (
            <>
              <Button
                look={goTo ? "secondary" : "primary"}
                disabled={busy}
                onClick={() => change("confirm")}
              >
                {words.confirm}
              </Button>
              <Button ref={opener} look="plain" className="-ml-2" disabled={busy} onClick={ask}>
                {m.release()}
              </Button>
            </>
          )}
        </div>
      )}
      {!receipt.readOnly && <WayBack receiptId={receipt.id} />}
    </div>
  );
}

/** The first thing to know about a gift of your own. */
export function Progress({ receipt }: { receipt: Receipt }) {
  const { kind, state, pledge } = receipt;
  if (state === "released") return null;
  const reserved = pledge
    ? m.pledged_title({ amount: amountOf(pledge.amount) })
    : m.reserved_title();
  return (
    <p className="mb-1.5 flex items-center gap-2 font-extrabold text-accent">
      <span className="grid size-6 place-items-center rounded-full bg-accent text-on-accent">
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

function nextStep({ kind, state, withdrawn }: Receipt): string {
  const words = wordsFor(kind);
  if (state === "bought") return withdrawn ? words.withdrawnDone : m.bought_next_step();
  return withdrawn ? words.withdrawn : words.nextStep;
}
