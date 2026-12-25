import { useLayoutEffect, useState } from "react";
import type { GuestWish } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Options } from "../ui/Options.tsx";
import { Message, Page } from "../ui/Page.tsx";
import { Parcel } from "../ui/Parcel.tsx";
import { ThemeContext } from "../ui/Themed.tsx";
import { Gift } from "./Gift.tsx";
import { Ideas } from "./Ideas.tsx";
import { Invitation } from "./Invitation.tsx";
import { useList } from "./useList.ts";
import { WishCard } from "./WishCard.tsx";

export function App({ publicId }: { publicId: string }) {
  const { state, stale, open, openOwnList, check, refresh, applyReceipt, applyUnlisted } =
    useList(publicId);
  const [announcement, setAnnouncement] = useState("");
  const list = state.status === "ready" ? state.list : null;
  const theme = list?.theme ?? DEFAULT_THEME;
  // On the whole page, whose background reaches beyond everything that React draws.
  useLayoutEffect(() => void (document.documentElement.dataset.theme = theme), [theme]);

  if (list) {
    const wishes = list.role === "guest" ? list.wishes : [];
    const unlisted = list.role === "guest" ? list.unlistedGifts : [];
    const hasGifts = unlisted.length > 0 || wishes.some(({ status }) => status === "mine");
    return (
      <ThemeContext value={theme}>
        <Page
          title={m.share_title()}
          announcement={announcement}
          cover={
            <Cover
              title={list.title}
              greeting={list.greeting}
              className="lg:min-h-full lg:[--x:8rem] lg:[--y:22dvh]"
            >
              {wishes.length > 0 && <Status wishes={wishes} />}
              {hasGifts && <MyGiftsLink />}
            </Cover>
          }
        >
          {stale && (
            <div className="mb-6 rounded-md bg-surface p-4 shadow-sheet">
              <p className="font-medium">{m.stale()}</p>
              <Button className="mt-3" onClick={() => void check()}>
                {m.check_again()}
              </Button>
            </div>
          )}
          <Ideas
            list={list}
            gifts={unlisted.map((receipt) => (
              <Gift
                key={receipt.id}
                receipt={receipt}
                disabled={stale}
                onChanged={applyUnlisted}
                onOutdated={refresh}
                announce={setAnnouncement}
              />
            ))}
          >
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
                <Card idea={wish}>
                  <Options kind={wish.kind} options={wish.options} />
                </Card>
              )
            }
          </Ideas>
          {hasGifts && <Invitation />}
        </Page>
      </ThemeContext>
    );
  }

  return (
    <Page title={m.share_title()} announcement={announcement}>
      {state.status === "loading" && <p className="text-lg text-muted">{m.loading()}</p>}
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
          <div className="mt-6 flex flex-wrap gap-3">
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
          <Button className="mt-5" onClick={() => void open()}>
            {m.try_again()}
          </Button>
        </Message>
      )}
    </Page>
  );
}

/** With more ideas than this, a row of parcels is no longer something to take in at a glance. */
const COUNTABLE = 14;
const ORDER = { mine: 0, covered: 1, available: 2 };

/** How far the list has come: a wrapped parcel for everything that somebody has. */
function Status({ wishes }: { wishes: GuestWish[] }) {
  const free = wishes.filter(({ status }) => status === "available").length;
  const inOrder = [...wishes].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return (
    <div className="mt-5 border-t-2 border-dashed border-line pt-4">
      {wishes.length <= COUNTABLE && (
        <div aria-hidden className="mb-2 flex flex-wrap gap-1.5">
          {inOrder.map(({ id, status }) =>
            status === "available" ? (
              <span key={id} className="size-7 rounded-sm border-2 border-dashed border-edge" />
            ) : (
              <Parcel key={id} className="size-7" />
            ),
          )}
        </div>
      )}
      <p className="text-lg font-bold">
        {free === 0 ? m.all_covered() : m.still_free({ free, total: wishes.length })}
      </p>
    </div>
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
    <a href="/my-gifts" className={buttonStyle("quiet", "-ml-2")}>
      {m.my_gifts()}
    </a>
  );
}
