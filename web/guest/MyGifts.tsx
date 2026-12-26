import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Receipt } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { getReceipts } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Gift } from "./Gift.tsx";
import { Invitation } from "./Invitation.tsx";
import { lastList } from "./lastList.ts";
import { OpenGift } from "./OpenGift.tsx";
import { Paused } from "./Paused.tsx";
import { MessagePage, Page } from "../ui/Page.tsx";
import { ThemeContext } from "../ui/Themed.tsx";

/** What a private link has after the #. */
const secretInAddress = () => location.hash.slice(1);

type State = { status: "loading" | "failed" | "paused" } | { status: "ready"; receipts: Receipt[] };

/** Everything this browser can manage, even from links that no longer work. */
export function MyGifts() {
  const [secret, setSecret] = useState(secretInAddress);
  useEffect(() => {
    // Opening a private link while this page is open only changes the part after the #.
    const onHashChange = () => setSecret(secretInAddress());
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, []);
  const [hasArrived, setHasArrived] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<State>({ status: "loading" });
  const [announcement, setAnnouncement] = useState("");
  const [list] = useState(lastList);
  const load = useCallback(async () => {
    const result = await getReceipts();
    if (result.ok) setState({ status: "ready", ...result.data });
    else setState({ status: result.code === "paused" ? "paused" : "failed" });
  }, []);
  useEffect(() => {
    if (!secret) void load();
  }, [secret, load]);
  const isReady = state.status === "ready";
  useLayoutEffect(() => {
    if (hasArrived && isReady) heading.current?.focus();
  }, [hasArrived, isReady]);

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
  if (secret) {
    return (
      <ThemeContext value={theme}>
        <OpenGift
          key={secret}
          secret={secret}
          onOpened={() => {
            history.replaceState(null, "", location.pathname);
            setSecret("");
            setHasArrived(true);
            setAnnouncement(m.gift_opened());
          }}
        />
      </ThemeContext>
    );
  }
  return (
    <ThemeContext value={theme}>
      {state.status === "paused" ? (
        <Paused {...page} onRetry={load} />
      ) : state.status === "failed" ? (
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
              <h1 ref={heading} tabIndex={-1} className="mt-1 text-3xl font-extrabold">
                {m.my_gifts()}
              </h1>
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
