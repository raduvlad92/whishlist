import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { selectedWishes } from "../../shared/selection.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AddressField } from "../ui/AddressField.tsx";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { contact } from "../ui/contact.ts";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { addressToShare } from "../ui/passOn.ts";
import { Question, useQuestion } from "../ui/Question.tsx";
import { amountOf } from "../ui/words.ts";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { audience, endedOn, hasEnded, languageOf, worksUntil } from "./Links.tsx";
import { Panel } from "./Panel.tsx";
import { QrCode } from "./QrCode.tsx";
import { useReadList } from "./reading.ts";
import { explain } from "./refusals.ts";
import { Loading, Notice, Screen, useNews } from "./Screen.tsx";
import { Thumb } from "./Thumb.tsx";

export type OwnShare = NonNullable<FunctionReturnType<typeof api.owner.shares.get>>;

/** What the page where links are made says when it leads here. */
type News = { isNew: boolean; isCopied: boolean; isChanged: boolean };

/** One link: passing it on, what it shows, replacing it and turning it off. */
export function LinkPage() {
  const { listId, shareId } = useParams();
  const list = useReadList(listId!);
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
  const { isNew, isCopied, isChanged } = useNews<News>();
  const [saved, setSaved] = useState("");
  // After the page appeared, because screen readers only notice changes to a region they know.
  useEffect(() => setSaved(isChanged ? m.saved() : ""), [isChanged]);
  useEffect(() => void (isCopied && setStatus(m.copied())), [isCopied]);
  const { expiresAt, selection, cap, suspended } = share;
  const shown = selectedWishes(list.wishes, selection, cap);
  const held = heldBack(selectedWishes(list.wishes, selection, null), shown);
  const name = list.profileName;
  const ended = hasEnded(share);
  const isOpen = !ended && !suspended;
  /** Nothing can be sent until there is a new address, so that is the next thing to do. */
  const [needsNew, setNeedsNew] = useState(false);
  const replaced = useRef<HTMLParagraphElement>(null);
  const replace = (look: "primary" | "row") => (
    <Replace share={share} look={look} onReplaced={() => setStatus(m.link_replaced())} />
  );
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
            {isNew && (
              <p className="mb-4 flex items-center gap-2 text-xl font-extrabold text-balance">
                <span className="rounded-full bg-accent p-1.5 text-on-accent motion-safe:animate-pop">
                  <Icon name="check" className="size-5 stroke-3" />
                </span>
                {m.link_ready()}
              </p>
            )}
            {/* A new version is a new link, so everything about the old one is forgotten. */}
            <Address
              key={share.version}
              share={share}
              onStatus={setStatus}
              onKnown={(isReadable) => {
                // The button that made the new address goes away now.
                if (needsNew && isReadable) replaced.current?.focus();
                setNeedsNew(!isReadable);
              }}
            />
            {needsNew && <div className="mt-4">{replace("primary")}</div>}
            <p
              ref={replaced}
              tabIndex={-1}
              role="status"
              className="mt-3 font-bold text-accent empty:mt-0"
            >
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
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="shows" className="text-2xl font-extrabold">
              {m.link_shows()}
            </h2>
            <Link to="edit" className={buttonStyle("secondary")}>
              <Icon name="edit" />
              {m.change_link()}
            </Link>
          </div>
          {share.greeting && (
            <p className="mt-4 rounded-md bg-tint px-4 py-3 text-lg leading-snug wrap-anywhere whitespace-pre-line">
              {share.greeting}
            </p>
          )}
          {shown.length === 0 && <p className="mt-4 text-muted">{m.link_shows_nothing()}</p>}
          {cap && <p className="mt-4">{m.link_cap_is({ amount: amountOf(cap) })}</p>}
          <Contents ideas={contentsOf(shown)} />
          {isOpen && (
            <p className="mt-3 flex items-center gap-2 text-muted">
              <Icon name={share.follows ? "plus" : "hidden"} className="size-4 text-accent" />
              {share.follows ? m.follows_on() : m.follows_off()}
            </p>
          )}
          {cap && held.length > 0 && (
            <div className="mt-5">
              <h3 className="text-lg font-extrabold">{m.held_title()}</h3>
              <p className="text-muted">{m.held_body({ amount: amountOf(cap) })}</p>
              <Contents ideas={held} />
            </div>
          )}
        </section>

        <Panel>
          {isOpen && !needsNew && replace("row")}
          <TurnOff share={share} />
        </Panel>
      </div>
    </Screen>
  );
}

/** An idea on a link, with the names of what belongs to it. */
type Content = Pick<OwnWish, "id" | "title" | "kind" | "picture"> & { parts: string[] };

const contentsOf = (wishes: OwnWish[]): Content[] =>
  wishes.map(({ id, title, kind, picture, options }) => ({
    id,
    title,
    kind,
    picture,
    parts: options.map(({ label }) => label).filter(Boolean),
  }));

/** What was approved but costs too much by now: whole options, or some of the shops of one. */
function heldBack(approved: OwnWish[], shown: OwnWish[]): Content[] {
  return approved.flatMap(({ id, title, kind, picture, options }) => {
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
    const parts = held.filter(Boolean);
    return held.length > 0 ? [{ id, title, kind, picture, parts }] : [];
  });
}

function Contents({ ideas }: { ideas: Content[] }) {
  const hasPictures = ideas.some(({ picture }) => picture !== null);
  return (
    <ul className="mt-4 divide-y divide-line rounded-md bg-surface shadow-sheet empty:hidden">
      {ideas.map((idea) => (
        <li key={idea.id} className="flex items-center gap-3 px-4 py-2">
          {hasPictures && <Thumb idea={idea} className="size-10" />}
          <span className="min-w-0 wrap-anywhere">
            <span className="font-bold">{idea.title}</span>
            {idea.parts.length > 0 && (
              <span className="text-muted"> · {idea.parts.join(", ")}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

type AddressState = "loading" | "failed" | "unreadable" | { path: string; secret: string };

type AddressProps = {
  share: OwnShare;
  onStatus: (status: string) => void;
  /** Older links can't show their address again. */
  onKnown: (isReadable: boolean) => void;
};

function Address({ share, onStatus, onKnown }: AddressProps) {
  const reveal = useAction(api.owner.shares.reveal);
  const [address, setAddress] = useState<AddressState>("loading");
  const [showsCode, setShowsCode] = useState(false);
  const known = useRef(onKnown);
  useEffect(() => void (known.current = onKnown));

  const load = useCallback(async () => {
    setAddress("loading");
    try {
      const { publicId, secret } = await reveal({ shareId: share.id });
      setAddress(secret ? { path: `/g/${publicId}`, secret } : "unreadable");
      known.current(secret !== null);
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

type ReplaceProps = { share: OwnShare; look: "primary" | "row"; onReplaced: () => void };

function Replace({ share, look, onReplaced }: ReplaceProps) {
  const rotate = useAction(api.owner.shares.rotate);
  return (
    <Change
      look={look}
      icon="renew"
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
      look="row"
      icon="off"
      title={m.turn_off()}
      question={m.turn_off_question()}
      consequence={m.turn_off_consequence()}
      yes={m.turn_off_yes()}
      carryOut={() => revoke({ shareId: share.id })}
    />
  );
}

type ChangeProps = {
  look: "primary" | "row";
  icon: IconName;
  title: string;
  question: string;
  /** Always the same words, whether or not anything was chosen through this link. */
  consequence: string;
  yes: string;
  carryOut: () => Promise<unknown>;
};

/** A change to the link that asks first. */
function Change({ look, icon, title, question, consequence, yes, carryOut }: ChangeProps) {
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
    <div>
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
        <Button ref={opener} look={look} onClick={ask}>
          <Icon name={icon} />
          {title}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}
