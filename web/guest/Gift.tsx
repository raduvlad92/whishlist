import { useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { Card } from "../ui/Card.tsx";
import { Commitment } from "./Commitment.tsx";

type Props = {
  receipt: Receipt;
  disabled?: boolean;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

/** A chosen gift on its own, without the idea it came from. */
export function Gift({ receipt, disabled, onChanged, onOutdated, announce }: Props) {
  const [answers, setAnswers] = useState(0);
  return (
    <Card
      idea={{ ...receipt, title: receipt.wishTitle }}
      look={receipt.state === "released" ? "open" : "mine"}
      answers={answers}
    >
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
