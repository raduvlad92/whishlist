import { useCallback, useEffect, useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { getReceipts } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Gift } from "./Gift.tsx";
import { Invitation } from "./Invitation.tsx";
import { lastList } from "./lastList.ts";
import { Message, Page } from "../ui/Page.tsx";

type State = { status: "loading" | "failed" } | { status: "ready"; receipts: Receipt[] };

/** Everything this browser has taken on, even from links that no longer work. */
export function MyGifts() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [announcement, setAnnouncement] = useState("");
  const [list] = useState(lastList);
  const load = useCallback(async () => {
    const result = await getReceipts();
    setState(result.ok ? { status: "ready", ...result.data } : { status: "failed" });
  }, []);
  useEffect(() => void load(), [load]);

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
    <Page title={m.my_gifts()} announcement={announcement}>
      {list && (
        <a href={`/g/${list}`} className={buttonStyle("quiet", "mb-3 -ml-2")}>
          <Icon name="back" className="size-4" />
          {m.back_to_list()}
        </a>
      )}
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
            <Invitation />
          </>
        ))}
    </Page>
  );
}
