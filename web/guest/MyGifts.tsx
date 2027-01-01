import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MyGifts as Gifts, Receipt } from "../../shared/contracts.ts";
import { readGiftAddress } from "../../shared/mail.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { giftIn } from "../../shared/translations.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { getReceipts } from "./api.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { dress } from "../ui/dress.ts";
import { Icon } from "../ui/Icon.tsx";
import { Gift } from "./Gift.tsx";
import { Invitation } from "./Invitation.tsx";
import { lastList } from "./lastList.ts";
import { NewLink } from "./NewLink.tsx";
import { OpenGift } from "./OpenGift.tsx";
import { Paused } from "./Paused.tsx";
import { ReaderContext } from "./reading.ts";
import { MessagePage, Page } from "../ui/Page.tsx";
import { PrivacyLink } from "../ui/PrivacyLink.tsx";
import { EmptyCards } from "../ui/Skeleton.tsx";
import { ThemeContext } from "../ui/Themed.tsx";
import { TranslatedNotice } from "../ui/TranslatedNotice.tsx";
import { useReader } from "../ui/translation.ts";

type State = { status: "loading" | "failed" | "paused" } | ({ status: "ready" } & Gifts);

/** Everything this browser can manage, even from links that no longer work. */
export function MyGifts() {
  const [hash, setHash] = useState(location.hash);
  const { secret, reference } = readGiftAddress(hash.slice(1));
  const isAway = secret !== null || reference !== null;
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    // Opening a private link while this page is open only changes the part after the #.
    const onHashChange = () => setHash(location.hash);
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, []);
  const [hasArrived, setHasArrived] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<State>({ status: "loading" });
  const [announcement, setAnnouncement] = useState("");
  const [list] = useState(lastList);
  const language = getLocale();
  const load = useCallback(async () => {
    const result = await getReceipts(language);
    if (result.ok) setState({ status: "ready", ...result.data });
    else setState({ status: result.code === "paused" ? "paused" : "failed" });
  }, [language]);
  useEffect(() => {
    if (!isAway) void load();
  }, [isAway, load]);
  const isReady = state.status === "ready";
  const texts = state.status === "ready" ? state.texts : undefined;
  const read = useReader(texts);
  useLayoutEffect(() => {
    if (hasArrived && isReady) heading.current?.focus();
  }, [hasArrived, isReady]);

  const replace = (changed: Receipt) =>
    setState((current) =>
      current.status === "ready"
        ? {
            ...current,
            receipts: current.receipts.map((old) => (old.id === changed.id ? changed : old)),
          }
        : current,
    );

  const theme = list?.theme ?? DEFAULT_THEME;
  useLayoutEffect(() => dress(theme, "paper"), [theme]);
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
          reference={reference}
          onOpened={() => {
            history.replaceState(null, "", location.pathname);
            setHash("");
            setHasArrived(true);
            setAnnouncement(m.gift_opened());
          }}
        />
      </ThemeContext>
    );
  }
  if (reference || isAsking) {
    return (
      <ThemeContext value={theme}>
        <NewLink key={reference} reference={reference} />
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
          {state.canAsk && (
            <Button look="secondary" className="mt-4 mb-1" onClick={() => setIsAsking(true)}>
              {m.ask_open()}
            </Button>
          )}
          {back && <div className="mt-3">{back}</div>}
        </MessagePage>
      ) : (
        <Page {...page}>
          {back}
          {state.status !== "ready" ? (
            <div className="animate-appear">
              <p className="mt-3 text-lg text-muted">{m.loading_gifts()}</p>
              <EmptyCards count={2} className="mt-6 grid gap-4 xl:grid-cols-2" />
            </div>
          ) : (
            <>
              <h1 ref={heading} tabIndex={-1} className="mt-1 text-3xl font-extrabold">
                {m.my_gifts()}
              </h1>
              <p className="mt-1 text-lg text-muted">{m.my_gifts_intro()}</p>
              <TranslatedNotice texts={texts} className="mt-2" />
              <ReaderContext value={read}>
                <div className="mt-6 grid gap-4 xl:grid-cols-2">
                  {state.receipts.map((receipt) => (
                    <Gift
                      key={receipt.id}
                      receipt={giftIn(read, receipt)}
                      isAway
                      onChanged={replace}
                      onOutdated={load}
                      announce={setAnnouncement}
                    />
                  ))}
                </div>
              </ReaderContext>
              <Invitation />
              <PrivacyLink className="mt-2 -ml-2" />
            </>
          )}
        </Page>
      )}
    </ThemeContext>
  );
}
