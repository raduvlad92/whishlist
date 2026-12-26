import { useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Card } from "../ui/Card.tsx";
import { Commitment, ideaOf, lookOf, Progress } from "./Commitment.tsx";

type Props = {
  receipt: Receipt;
  /** On a page of its own and not on the list, because someone may have gifts from several. */
  isAway?: boolean;
  disabled?: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

/** A chosen gift on its own, without the idea it came from. */
export function Gift({
  receipt,
  isAway = false,
  disabled,
  onChanged,
  onOutdated,
  announce,
}: Props) {
  const [answers, setAnswers] = useState(0);
  return (
    <Card
      idea={ideaOf(receipt)}
      look={lookOf(receipt)}
      status={<Progress receipt={receipt} />}
      answers={answers}
      level={isAway ? 2 : 3}
    >
      {isAway && receipt.listTitle && (
        <p className="mt-1 text-muted wrap-anywhere">{m.from_list({ list: receipt.listTitle })}</p>
      )}
      <Commitment
        receipt={receipt}
        disabled={disabled}
        onChanged={onChanged}
        onOutdated={onOutdated}
        onAnswer={(message) => {
          announce(message);
          setAnswers((count) => count + 1);
        }}
      />
    </Card>
  );
}
