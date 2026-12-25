import { useCallback, useEffect, useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { getReceipts } from "./api.ts";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Commitment } from "./Commitment.tsx";
import { Message, Page } from "./Page.tsx";

type State = { status: "loading" | "failed" } | { status: "ready"; receipts: Receipt[] };

/** Everything this browser has taken on, even from links that no longer work. */
export function MyGifts() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [announcement, setAnnouncement] = useState("");
  const load = useCallback(async () => {
    const result = await getReceipts();
    setState(result.ok ? { status: "ready", ...result.data } : { status: "failed" });
  }, []);
  useEffect(() => {
    document.title = m.my_gifts();
    void load();
  }, [load]);

  const replace = (changed: Receipt) =>
    setState((current) =>
      current.status === "ready"
        ? {
            status: "ready",
            receipts: current.receipts.map((old) => (old.id === changed.id ? changed : old)),
          }
        : current,
    );

  return (
    <Page announcement={announcement}>
      {state.status === "loading" && <p className="text-muted">{m.loading_gifts()}</p>}
      {state.status === "failed" && (
        <Message title={m.failed_gifts_title()} body={m.failed_body()}>
          <Button className="mt-4" onClick={() => void load()}>
            {m.try_again()}
          </Button>
        </Message>
      )}
      {state.status === "ready" &&
        (state.receipts.length === 0 ? (
          <Message title={m.no_gifts_title()} body={m.no_gifts_body()} />
        ) : (
          <>
            <Message title={m.my_gifts()} body={m.my_gifts_intro()} />
            <div className="mt-6 grid gap-4">
              {state.receipts.map((receipt) => (
                <Gift
                  key={receipt.id}
                  receipt={receipt}
                  onChanged={replace}
                  onOutdated={load}
                  announce={setAnnouncement}
                />
              ))}
            </div>
          </>
        ))}
    </Page>
  );
}

type GiftProps = {
  receipt: Receipt;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
  announce: (message: string) => void;
};

function Gift({ receipt, onChanged, onOutdated, announce }: GiftProps) {
  const [answers, setAnswers] = useState(0);
  return (
    <Card title={receipt.wishTitle} answers={answers}>
      <Commitment
        receipt={receipt}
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
