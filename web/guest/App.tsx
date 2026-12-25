import { useState } from "react";
import type { ListView, RecipientWish } from "../../shared/contracts.ts";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button } from "../ui/Button.tsx";
import { Message, Page } from "../ui/Page.tsx";
import { Gift } from "./Gift.tsx";
import { useList } from "./useList.ts";
import { WishCard } from "./WishCard.tsx";

export function App({ publicId }: { publicId: string }) {
  const { state, stale, open, check, refresh, applyReceipt, applyUnlisted } =
    useList(publicId);
  const [announcement, setAnnouncement] = useState("");

  return (
    <Page announcement={announcement}>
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
      {state.status === "failed" && (
        <Message title={m.failed_title()} body={m.failed_body()}>
          <Button className="mt-4" onClick={() => void open()}>
            {m.try_again()}
          </Button>
        </Message>
      )}
      {state.status === "ready" && (
        <>
          <h1 className="text-3xl font-bold text-balance">{state.list.title}</h1>
          {state.list.greeting && <p className="mt-2 text-lg text-muted">{state.list.greeting}</p>}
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
          <div className="mt-6 grid gap-4">
            {state.list.role === "guest" &&
              state.list.unlistedGifts.map((receipt) => (
                <Gift
                  key={receipt.id}
                  receipt={receipt}
                  disabled={stale}
                  onChanged={applyUnlisted}
                  onOutdated={refresh}
                  announce={setAnnouncement}
                />
              ))}
            {state.list.role === "guest"
              ? state.list.wishes.map((wish) => (
                  <WishCard
                    key={wish.id}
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
                ))
              : state.list.wishes.map((wish) => <RecipientCard key={wish.id} wish={wish} />)}
          </div>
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

function Summary({ list }: { list: ListView }) {
  if (list.wishes.length === 0) return <p className="mt-6">{m.nothing_to_show()}</p>;
  const allCovered =
    list.role === "guest" && list.wishes.every((wish) => wish.status === "covered");
  return allCovered ? <p className="mt-6 font-medium">{m.all_covered()}</p> : null;
}

function RecipientCard({ wish }: { wish: RecipientWish }) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-xl font-semibold text-balance">{wish.title}</h2>
      {wish.note && <p className="mt-1 text-muted">{wish.note}</p>}
      <ul className="mt-4 divide-y divide-line border-t border-line">
        {wish.options.map((option) => (
          <li key={option.id} className="py-3">
            {option.label && <p className="font-medium">{option.label}</p>}
            {option.price && <p className="text-muted">{formatPrice(option.price, getLocale())}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}
