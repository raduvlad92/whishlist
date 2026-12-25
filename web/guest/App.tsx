import { useLayoutEffect, useRef, useState } from "react";
import type { GuestWish } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Options } from "../ui/Options.tsx";
import { MessagePage, Page } from "../ui/Page.tsx";
import { Dot } from "../ui/Parcel.tsx";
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

  /** Only the first shop link of a visit leads to a question. After that it would be in the way. */
  const hasAsked = useRef(false);
  const askFirst = () => {
    if (hasAsked.current) return false;
    hasAsked.current = true;
    return true;
  };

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
              className="lg:min-h-full lg:[--x:4.75rem] lg:[--y:18dvh]"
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
            {(wish, place) =>
              "status" in wish ? (
                <WishCard
                  publicId={publicId}
                  wish={wish}
                  {...place}
                  disabled={stale}
                  askFirst={askFirst}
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

  const page = { title: m.share_title(), announcement };
  switch (state.status) {
    case "unavailable":
      return (
        <MessagePage {...page} heading={m.unavailable_title()} body={m.unavailable_body()}>
          <ChoseEarlier />
        </MessagePage>
      );
    case "incomplete":
      return (
        <MessagePage {...page} heading={m.incomplete_title()} body={m.incomplete_body()}>
          <ChoseEarlier />
        </MessagePage>
      );
    case "own_list":
      return (
        <MessagePage {...page} heading={m.own_list_title()} body={m.own_list_body()}>
          <div className="mt-4 mb-1 flex flex-wrap gap-3">
            <a href="/lists" className={buttonStyle()}>
              {m.back_to_my_lists()}
            </a>
            <Button look="secondary" onClick={() => void openOwnList()}>
              {m.show_anyway()}
            </Button>
          </div>
        </MessagePage>
      );
    case "failed":
      return (
        <MessagePage {...page} heading={m.failed_title()} body={m.failed_body()}>
          <Button className="mt-4 mb-1" onClick={() => void open()}>
            {m.try_again()}
          </Button>
        </MessagePage>
      );
    default:
      // Without any paper, because nobody knows yet which one it will be.
      return (
        <main className="px-5 pt-8">
          <p role="status" className="text-lg text-muted">
            {m.loading()}
          </p>
        </main>
      );
  }
}

/** With more ideas than this, a row of parcels is no longer something to take in at a glance. */
const COUNTABLE = 12;
const ORDER = { mine: 0, covered: 1, available: 2 };

/** How far the list has come: a wrapped parcel for everything that somebody has. */
function Status({ wishes }: { wishes: GuestWish[] }) {
  const total = wishes.length;
  const free = wishes.filter(({ status }) => status === "available").length;
  const isCountable = total <= COUNTABLE;
  const inOrder = [...wishes].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return (
    <div className="mt-4 border-t-2 border-dashed border-line pt-3">
      {isCountable && (
        <div
          aria-hidden
          className="mb-1.5 grid auto-cols-[minmax(0,1.75rem)] grid-flow-col gap-1.5"
        >
          {inOrder.map(({ id, status }) =>
            status === "available" ? (
              <span
                key={id}
                className="aspect-square rounded-xs border-2 border-dashed border-edge"
              />
            ) : (
              <Dot key={id} />
            ),
          )}
        </div>
      )}
      {/* An empty bar would look like something that is still loading. */}
      {!isCountable && free < total && (
        <div aria-hidden className="mt-1 mb-2 border-2 border-dashed border-edge">
          <div
            className="h-3.5 bg-ribbon"
            style={{ width: `${(100 * (total - free)) / total}%` }}
          />
        </div>
      )}
      <p className="text-lg font-bold">
        {free === 0 ? m.all_covered() : m.still_free({ free, total })}
      </p>
    </div>
  );
}

/** A reservation outlives the link it was made through, so there has to be a way to it from here. */
function ChoseEarlier() {
  return (
    <div className="mt-4 border-t-2 border-dashed border-line pt-3">
      <p>{m.chose_earlier()}</p>
      <MyGiftsLink />
    </div>
  );
}

function MyGiftsLink() {
  return (
    <a href="/my-gifts" className={buttonStyle("quiet", "-ml-2")}>
      {m.my_gifts()}
      <Icon name="next" className="size-4" />
    </a>
  );
}
