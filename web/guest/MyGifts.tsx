import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { getReceipts } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Gift } from "./Gift.tsx";
import { Invitation } from "./Invitation.tsx";
import { lastList } from "./lastList.ts";
import { MessagePage, Page } from "../ui/Page.tsx";
import { ThemeContext } from "../ui/Themed.tsx";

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

  const theme = list?.theme ?? DEFAULT_THEME;
  useLayoutEffect(() => void (document.documentElement.dataset.theme = theme), [theme]);
  const page = { title: m.my_gifts(), announcement };
  const back = list && (
    <a href={`/g/${list.publicId}`} className={buttonStyle("quiet", "-ml-2")}>
      <Icon name="back" className="size-4" />
      {m.back_to_list()}
    </a>
  );
  return (
    <ThemeContext value={theme}>
      {state.status === "failed" ? (
        <MessagePage {...page} heading={m.failed_gifts_title()} body={m.failed_body()}>
          <Button className="mt-4 mb-1" onClick={() => void load()}>
            {m.try_again()}
          </Button>
        </MessagePage>
      ) : state.status === "ready" && state.receipts.length === 0 ? (
        <MessagePage {...page} heading={m.no_gifts_title()} body={m.no_gifts_body()}>
          {back && <div className="mt-3">{back}</div>}
        </MessagePage>
      ) : (
        <Page {...page}>
          {back}
          {state.status !== "ready" ? (
            <p className="mt-3 text-lg text-muted">{m.loading_gifts()}</p>
          ) : (
            <>
              <h1 className="mt-1 text-3xl font-extrabold">{m.my_gifts()}</h1>
              <p className="mt-1 text-lg text-muted">{m.my_gifts_intro()}</p>
              <div className="mt-6 grid gap-4 xl:grid-cols-2">
                {state.receipts.map((receipt) => (
                  <Gift
                    key={receipt.id}
                    receipt={receipt}
                    showList
                    onChanged={replace}
                    onOutdated={load}
                    announce={setAnnouncement}
                  />
                ))}
              </div>
              <Invitation />
            </>
          )}
        </Page>
      )}
    </ThemeContext>
  );
}
