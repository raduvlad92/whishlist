import { useLayoutEffect, useState } from "react";
import type { ListView } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Greeting } from "../ui/Greeting.tsx";
import { Options, PriceSource } from "../ui/Options.tsx";
import { Message, Page } from "../ui/Page.tsx";
import { Terms } from "../ui/Terms.tsx";
import { Gift } from "./Gift.tsx";
import { Ideas } from "./Ideas.tsx";
import { useList } from "./useList.ts";
import { WishCard } from "./WishCard.tsx";

export function App({ publicId }: { publicId: string }) {
  const { state, stale, open, openOwnList, check, refresh, applyReceipt, applyUnlisted } =
    useList(publicId);
  const [announcement, setAnnouncement] = useState("");
  const theme = state.status === "ready" ? state.list.theme : DEFAULT_THEME;
  // On the whole page, whose background reaches beyond everything that React draws.
  useLayoutEffect(() => void (document.documentElement.dataset.theme = theme), [theme]);

  return (
    <Page title={m.share_title()} announcement={announcement}>
      {state.status === "loading" && <p className="text-muted">{m.loading()}</p>}
      {state.status === "unavailable" && (
        <Message title={m.unavailable_title()} body={m.unavailable_body()}>
          <ChoseEarlier />
        </Message>
      )}
      {state.status === "incomplete" && (
        <Message title={m.incomplete_title()} body={m.incomplete_body()}>
          <ChoseEarlier />
        </Message>
      )}
      {state.status === "own_list" && (
        <Message title={m.own_list_title()} body={m.own_list_body()}>
          <div className="mt-6 flex flex-wrap gap-2">
            <a href="/lists" className={buttonStyle()}>
              {m.back_to_my_lists()}
            </a>
            <Button look="secondary" onClick={() => void openOwnList()}>
              {m.show_anyway()}
            </Button>
          </div>
        </Message>
      )}
      {state.status === "failed" && (
        <Message title={m.failed_title()} body={m.failed_body()}>
          <Button className="mt-4" onClick={() => void open()}>
            {m.try_again()}
          </Button>
        </Message>
      )}
      {state.status === "ready" && (
        <>
          <Cover theme={theme} />
          <h1 className="mt-6 text-3xl font-bold text-balance">{state.list.title}</h1>
          <Greeting>{state.list.greeting}</Greeting>
          {state.list.role === "guest" &&
            (state.list.unlistedGifts.length > 0 ||
              state.list.wishes.some(({ status }) => status === "mine")) && <MyGiftsLink />}
          {stale && (
            <div className="mt-6 rounded-xl border border-line p-4">
              <p>{m.stale()}</p>
              <Button className="mt-3" onClick={() => void check()}>
                {m.check_again()}
              </Button>
            </div>
          )}
          <Summary list={state.list} />
          <PriceSource wishes={openWishes(state.list)} />
          {state.list.role === "guest" &&
            state.list.unlistedGifts.map((receipt) => (
              <div key={receipt.id} className="mt-4">
                <Gift
                  receipt={receipt}
                  disabled={stale}
                  onChanged={applyUnlisted}
                  onOutdated={refresh}
                  announce={setAnnouncement}
                />
              </div>
            ))}
          <Ideas list={state.list}>
            {(wish) =>
              "status" in wish ? (
                <WishCard
                  publicId={publicId}
                  wish={wish}
                  disabled={stale}
                  onReceipt={(receipt) => {
                    applyReceipt(wish.id, receipt);
                    void refresh();
                  }}
                  onOutdated={refresh}
                  announce={setAnnouncement}
                />
              ) : (
                <Card title={wish.title} note={wish.note} mostWanted={wish.mostWanted}>
                  <Terms {...wish} />
                  <Options kind={wish.kind} options={wish.options} />
                </Card>
              )
            }
          </Ideas>
        </>
      )}
    </Page>
  );
}

/** A reservation outlives the link it was made through, so there has to be a way to it from here. */
function ChoseEarlier() {
  return (
    <>
      <p className="mt-6">{m.chose_earlier()}</p>
      <MyGiftsLink />
    </>
  );
}

function MyGiftsLink() {
  return (
    <a
      href="/my-gifts"
      className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4"
    >
      {m.my_gifts()}
    </a>
  );
}

/** Ideas whose options are on the page. */
const openWishes = (list: ListView) =>
  list.role === "guest" ? list.wishes.filter(({ status }) => status === "available") : list.wishes;

function Summary({ list }: { list: ListView }) {
  if (list.wishes.length === 0) return <p className="mt-6">{m.nothing_to_show()}</p>;
  const allCovered =
    list.role === "guest" && list.wishes.every((wish) => wish.status === "covered");
  return allCovered ? <p className="mt-6 font-medium">{m.all_covered()}</p> : null;
}
