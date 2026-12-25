import { useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Card } from "../ui/Card.tsx";
import { Commitment, ideaOf, Progress } from "./Commitment.tsx";

type Props = {
  receipt: Receipt;
  /** Away from the list, where someone may have gifts from several. */
  showList?: boolean;
  disabled?: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

/** A chosen gift on its own, without the idea it came from. */
export function Gift({
  receipt,
  showList = false,
  disabled,
  onChanged,
  onOutdated,
  announce,
}: Props) {
  const [answers, setAnswers] = useState(0);
  return (
    <Card
      idea={ideaOf(receipt)}
      look={receipt.state === "released" ? "open" : "mine"}
      status={<Progress receipt={receipt} />}
      answers={answers}
    >
      {showList && receipt.listTitle && (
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
