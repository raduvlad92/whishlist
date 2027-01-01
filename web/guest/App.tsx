import { useLayoutEffect, useRef, useState } from "react";
import { isHeld } from "../../shared/commitments.ts";
import type { GuestWish, Receipt } from "../../shared/contracts.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Coverage } from "../ui/Coverage.tsx";
import { Options } from "../ui/Options.tsx";
import { MessagePage, Page } from "../ui/Page.tsx";
import { ContributionCard } from "./ContributionCard.tsx";
import { PrivacyLink } from "../ui/PrivacyLink.tsx";
import { EmptyCards } from "../ui/Skeleton.tsx";
import { ThemeContext } from "../ui/Themed.tsx";
import { Gift } from "./Gift.tsx";
import { Ideas } from "./Ideas.tsx";
import { Invitation } from "./Invitation.tsx";
import { MyGiftsLink } from "./MyGiftsLink.tsx";
import { Paused } from "./Paused.tsx";
import { coverOf, pictureOf } from "./picture.tsx";
import { Report } from "./Report.tsx";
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
              picture={coverOf(publicId, list.cover)}
              className="lg:min-h-full lg:[--x:4.75rem] lg:[--y:18dvh]"
            >
              {wishes.length > 0 && (
                <div className="mt-4 border-t-2 border-dashed border-line pt-3">
                  <Coverage
                    covered={wishes.filter(isCovered).length}
                    total={wishes.length}
                    complete={m.all_covered()}
                  />
                </div>
              )}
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
            {(wish, { upTo, isSettled, isBesidePicture }) => {
              if (!("status" in wish)) {
                return (
                  <Card
                    idea={wish}
                    picture={pictureOf(publicId, wish)}
                    isBesidePicture={isBesidePicture}
                  >
                    <Options kind={wish.kind} options={wish.options} />
                  </Card>
                );
              }
              const common = {
                publicId,
                isSettled,
                isBesidePicture,
                disabled: stale,
                onReceipt: (receipt: Receipt) => {
                  applyReceipt(wish.id, receipt);
                  void refresh();
                },
                onOutdated: refresh,
                announce: setAnnouncement,
              };
              return wish.progress ? (
                <ContributionCard wish={wish} progress={wish.progress} {...common} />
              ) : (
                <WishCard wish={wish} upTo={upTo} askFirst={askFirst} {...common} />
              );
            }}
          </Ideas>
          {hasGifts && <Invitation />}
          <Report publicId={publicId} wishes={list.wishes} disabled={stale} onOutdated={refresh} />
          <PrivacyLink className="-ml-2" />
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
    case "paused":
      return <Paused {...page} onRetry={open} />;
    case "failed":
      return (
        <MessagePage {...page} heading={m.failed_title()} body={m.failed_body()}>
          <Button className="mt-4 mb-1" onClick={() => void open()}>
            {m.try_again()}
          </Button>
        </MessagePage>
      );
    default:
      return <Opening />;
  }
}

/** The tag is there already, but no paper, because nobody knows yet which one it will be. */
function Opening() {
  return (
    <main className="animate-appear lg:grid lg:grid-cols-[25rem_minmax(0,1fr)]">
      <div className="cover bg-tint px-4 pt-18 pb-5 lg:h-dvh lg:pt-[calc(18dvh+1.75rem)] lg:pl-8">
        <div className="gift-tag h-56 max-w-md bg-surface px-5 pt-10">
          <p role="status" className="text-2xl font-extrabold text-muted">
            {m.loading()}
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl px-4 pt-8 sm:px-6 xl:max-w-5xl">
        <EmptyCards count={4} hasPicture className="grid gap-4 xl:grid-cols-2" />
      </div>
    </main>
  );
}

/** Your own part in a contribution does not complete it. */
const isCovered = (wish: GuestWish) => {
  if (wish.progress) return wish.progress.missing.amountMinor === 0;
  return wish.status === "mine" ? isHeld(wish.receipt.state) : wish.status === "covered";
};

/** A reservation outlives the link it was made through, so there has to be a way to it from here. */
function ChoseEarlier() {
  return (
    <div className="mt-4 border-t-2 border-dashed border-line pt-3">
      <p>{m.chose_earlier()}</p>
      <MyGiftsLink />
    </div>
  );
}
