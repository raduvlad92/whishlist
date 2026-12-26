import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { selectedWishes } from "../../shared/selection.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AddressField, addressToShare } from "../ui/AddressField.tsx";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { contact } from "../ui/contact.ts";
import { Icon } from "../ui/Icon.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { amountOf } from "../ui/words.ts";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { audience, endedOn, hasEnded, languageOf, worksUntil } from "./Links.tsx";
import { QrCode } from "./QrCode.tsx";
import { explain } from "./refusals.ts";
import { Loading, Notice, Screen, useNews } from "./Screen.tsx";

export type OwnShare = NonNullable<FunctionReturnType<typeof api.owner.shares.get>>;

/** One link: passing it on, what it shows, replacing it and turning it off. */
export function LinkPage() {
  const { listId, shareId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const share = useQuery(api.owner.shares.get, { shareId: shareId! });
  if (list === undefined || share === undefined) return <Loading />;
  if (list === null || share?.listId !== list.id) return <Missing />;
  return share.state === "active" ? (
    <ActiveLink list={list} share={share} />
  ) : (
    // Its own key, so that focus moves here when a link is turned off.
    <Screen key="off" title={share.label} intro={m.link_off()}>
      <Link to={`/lists/${list.id}`} className={buttonStyle("primary", "mt-6")}>
        {m.back_to_list()}
      </Link>
    </Screen>
  );
}

function ActiveLink({ list, share }: { list: OwnList; share: OwnShare }) {
  const [status, setStatus] = useState("");
  const { isNew, isChanged } = useNews<{ isNew: boolean; isChanged: boolean }>();
  const [saved, setSaved] = useState("");
  // After the page appeared, because screen readers only notice changes to a region they know.
  useEffect(() => setSaved(isChanged ? m.saved() : ""), [isChanged]);
  const { expiresAt, selection, cap, suspended } = share;
  const shown = selectedWishes(list.wishes, selection, cap);
  const held = heldBack(selectedWishes(list.wishes, selection, null), shown);
  const name = list.profileName;
  const ended = hasEnded(share);
  const isOpen = !ended && !suspended;
  return (
    <Screen
      title={share.label}
      intro={audience(share.role, list)}
      back={{ to: `/lists/${list.id}`, label: list.title }}
      isWide
    >
      <p role="status" className="mt-2 font-bold text-accent empty:mt-0">
        {saved}
      </p>
      <div className="mt-6 grid items-start gap-x-10 gap-y-8 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        {suspended ? (
          <div className="rounded-md bg-surface p-5 shadow-sheet">
            <p className="text-xl font-extrabold">{m.link_stopped_title()}</p>
            <p className="mt-1">{m.link_stopped_body()}</p>
            {contact && <p className="mt-3">{m.link_stopped_contact({ email: contact.email })}</p>}
          </div>
        ) : ended ? (
          <div className="rounded-md bg-surface p-5 shadow-sheet">
            <p className="text-xl font-extrabold">{endedOn(expiresAt!)}</p>
            <p className="mt-1">{m.link_ended_hint()}</p>
            <Link to="edit" className={buttonStyle("primary", "mt-4")}>
              {m.choose_later_day()}
            </Link>
          </div>
        ) : (
          <div className="rounded-md bg-surface p-5 shadow-sheet">
            {isNew && <p className="mb-4 text-xl font-extrabold text-balance">{m.link_ready()}</p>}
            {/* A new version is a new link, so everything about the old one is forgotten. */}
            <Address key={share.version} share={share} onStatus={setStatus} />
            <p role="status" className="mt-3 font-bold text-accent empty:mt-0">
              {status}
            </p>
            {expiresAt !== null && <p className="mt-2 font-medium">{worksUntil(expiresAt)}</p>}
            {share.language && <p className="mt-2 font-medium">{languageOf(share.language)}</p>}
            <p className="mt-3 text-muted">
              {share.role === "guest" ? m.guest_link_advice({ name }) : m.recipient_link_advice()}
            </p>
          </div>
        )}

        <section aria-labelledby="shows" className="lg:row-span-2">
          <h2 id="shows" className="text-2xl font-extrabold">
            {m.link_shows()}
          </h2>
          {share.greeting && (
            <p className="mt-2 text-lg wrap-anywhere whitespace-pre-line text-muted">
              {share.greeting}
            </p>
          )}
          {shown.length === 0 && <p className="mt-2 text-muted">{m.link_shows_nothing()}</p>}
          {cap && <p className="mt-2">{m.link_cap_is({ amount: amountOf(cap) })}</p>}
          <Contents ideas={contentsOf(shown)} />
          {cap && held.length > 0 && (
            <div className="mt-5">
              <h3 className="text-lg font-extrabold">{m.held_title()}</h3>
              <p className="text-muted">{m.held_body({ amount: amountOf(cap) })}</p>
              <Contents ideas={held} />
            </div>
          )}
          <Link to="edit" className={buttonStyle("secondary", "mt-5")}>
            <Icon name="edit" />
            {m.change_link()}
          </Link>
          {isOpen && <p className="mt-2 text-muted">{m.change_link_hint()}</p>}
        </section>

        <div className="divide-y divide-line rounded-md bg-surface shadow-sheet">
          {isOpen && <Replace share={share} onReplaced={() => setStatus(m.link_replaced())} />}
          <TurnOff share={share} />
        </div>
      </div>
    </Screen>
  );
}

/** An idea on a link, with the names of what belongs to it. */
type Content = { id: string; title: string; parts: string[] };

const contentsOf = (wishes: OwnWish[]): Content[] =>
  wishes.map(({ id, title, options }) => ({
    id,
    title,
    parts: options.map(({ label }) => label).filter(Boolean),
  }));

/** What was approved but costs too much by now: whole options, or some of the shops of one. */
function heldBack(approved: OwnWish[], shown: OwnWish[]): Content[] {
  return approved.flatMap(({ id, title, options }) => {
    const visible = shown.find((wish) => wish.id === id)?.options ?? [];
    const held = options.flatMap((option) => {
      const same = visible.find((other) => other.id === option.id);
      if (!same) return [option.label];
      const isShown = (offerId: string) => same.offers.some((offer) => offer.id === offerId);
      const shops = option.offers.filter((offer) => !isShown(offer.id));
      return shops.map(({ url }) =>
        option.label ? `${option.label} (${shopHost(url)})` : shopHost(url),
      );
    });
    return held.length > 0 ? [{ id, title, parts: held.filter(Boolean) }] : [];
  });
}

function Contents({ ideas }: { ideas: Content[] }) {
  return (
    <ul className="mt-4 divide-y divide-line rounded-md bg-surface shadow-sheet empty:hidden">
      {ideas.map(({ id, title, parts }) => (
        <li key={id} className="px-5 py-2.5 wrap-anywhere">
          <span className="font-bold">{title}</span>
          {parts.length > 0 && <span className="text-muted"> · {parts.join(", ")}</span>}
        </li>
      ))}
    </ul>
  );
}

type AddressState = "loading" | "failed" | "unreadable" | { path: string; secret: string };

function Address({ share, onStatus }: { share: OwnShare; onStatus: (status: string) => void }) {
  const reveal = useAction(api.owner.shares.reveal);
  const [address, setAddress] = useState<AddressState>("loading");
  const [showsCode, setShowsCode] = useState(false);

  const load = useCallback(async () => {
    setAddress("loading");
    try {
      const { publicId, secret } = await reveal({ shareId: share.id });
      setAddress(secret ? { path: `/g/${publicId}`, secret } : "unreadable");
    } catch {
      setAddress("failed");
    }
  }, [reveal, share.id]);
  useEffect(() => void load(), [load]);

  if (address === "failed") {
    return (
      <Notice>
        <p>{m.link_failed()}</p>
        <Button look="secondary" className="mt-3" onClick={() => void load()}>
          {m.try_again()}
        </Button>
      </Notice>
    );
  }
  if (address === "unreadable") return <p className="font-medium">{m.link_unreadable()}</p>;

  // Whoever gets it most likely speaks the same language as the organiser.
  const language = share.language ?? getLocale();
  const url = address === "loading" ? "" : addressToShare(address.path, address.secret, language);
  return (
    <div>
      <AddressField label={m.link_address()} url={url} onStatus={onStatus}>
        <Button
          look="secondary"
          disabled={!url}
          aria-expanded={showsCode}
          onClick={() => setShowsCode(!showsCode)}
        >
          <Icon name="qr" />
          {m.qr_code()}
        </Button>
      </AddressField>
      {showsCode && url && <QrCode url={url} />}
    </div>
  );
}

function Replace({ share, onReplaced }: { share: OwnShare; onReplaced: () => void }) {
  const rotate = useAction(api.owner.shares.rotate);
  return (
    <Change
      title={m.replace_link()}
      question={m.replace_question()}
      consequence={m.replace_consequence()}
      yes={m.replace_yes()}
      carryOut={async () => {
        await rotate({ shareId: share.id, version: share.version });
        onReplaced();
      }}
    />
  );
}

function TurnOff({ share }: { share: OwnShare }) {
  const revoke = useMutation(api.owner.shares.revoke);
  return (
    <Change
      title={m.turn_off()}
      question={m.turn_off_question()}
      consequence={m.turn_off_consequence()}
      yes={m.turn_off_yes()}
      carryOut={() => revoke({ shareId: share.id })}
    />
  );
}

type ChangeProps = {
  title: string;
  question: string;
  /** Always the same words, whether or not anything was chosen through this link. */
  consequence: string;
  yes: string;
  carryOut: () => Promise<unknown>;
};

/** A change to the link that asks first. */
function Change({ title, question, consequence, yes, carryOut }: ChangeProps) {
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await carryOut();
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
    close();
  }

  return (
    <div className="px-5 py-1.5 has-[[role=group]]:pb-5">
      {asking ? (
        <Question
          question={question}
          consequence={consequence}
          yes={yes}
          busy={busy}
          onYes={() => void confirm()}
          onNo={close}
        />
      ) : (
        <Button ref={opener} look="plain" className="-ml-2" onClick={ask}>
          {title}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}
