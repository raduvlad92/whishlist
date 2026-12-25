import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { selectedWishes } from "../../shared/selection.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Greeting } from "../ui/Greeting.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Missing, type OwnList } from "./ListPage.tsx";
import { audience, endedOn, hasEnded, languageOf, worksUntil } from "./Links.tsx";
import { QrCode } from "./QrCode.tsx";
import { explain } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";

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
  const shown = selectedWishes(list.wishes, share.selection);
  const name = list.profileName;
  const { expiresAt } = share;
  const ended = hasEnded(share);
  return (
    <Screen title={share.label} intro={audience(share.role, list)}>
      {ended ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-4">
          <p className="font-semibold">{endedOn(expiresAt!)}</p>
          <p>{m.link_ended_hint()}</p>
        </div>
      ) : (
        <>
          {/* A new version is a new link, so everything about the old one is forgotten. */}
          <Address key={share.version} share={share} onStatus={setStatus} />
          <p role="status" className="mt-2 min-h-6 font-medium">
            {status}
          </p>
          {expiresAt !== null && <p className="mt-2 font-medium">{worksUntil(expiresAt)}</p>}
          {share.language && <p className="mt-2 font-medium">{languageOf(share.language)}</p>}
          <p className="mt-2 text-muted">
            {share.role === "guest" ? m.guest_link_advice({ name }) : m.recipient_link_advice()}
          </p>
        </>
      )}

      <section aria-labelledby="shows" className="mt-8">
        <h2 id="shows" className="text-2xl font-semibold">
          {m.link_shows()}
        </h2>
        <Greeting>{share.greeting}</Greeting>
        {shown.length === 0 && <p className="mt-2 text-muted">{m.link_shows_nothing()}</p>}
        <ul className="mt-2 grid gap-1">
          {shown.map(({ id, title, options }) => {
            const labels = options.map(({ label }) => label).filter(Boolean);
            return (
              <li key={id}>
                {title}
                {labels.length > 0 && <span className="text-muted"> · {labels.join(", ")}</span>}
              </li>
            );
          })}
        </ul>
        <Link to="edit" className={buttonStyle("secondary", "mt-4")}>
          {m.change_link()}
        </Link>
      </section>

      {!ended && <Replace share={share} onReplaced={() => setStatus(m.link_replaced())} />}
      <TurnOff share={share} />
      <Link to={`/lists/${list.id}`} className={buttonStyle("quiet", "mt-8 -ml-2")}>
        {m.back_to_list()}
      </Link>
    </Screen>
  );
}

type AddressState = "loading" | "failed" | "unreadable" | { url: string };

/** Phones have a menu for passing things on to other apps. Most desktop browsers do not. */
const canShare = "share" in navigator;

function Address({ share, onStatus }: { share: OwnShare; onStatus: (status: string) => void }) {
  const reveal = useAction(api.owner.shares.reveal);
  const [address, setAddress] = useState<AddressState>("loading");
  const [showsCode, setShowsCode] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setAddress("loading");
    try {
      const { publicId, secret } = await reveal({ shareId: share.id });
      setAddress(secret ? { url: `${location.origin}/g/${publicId}#${secret}` } : "unreadable");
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
  if (address === "unreadable") return <Notice>{m.link_unreadable()}</Notice>;

  const url = address === "loading" ? "" : address.url;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      onStatus(m.copied());
    } catch {
      input.current?.select();
      onStatus(m.copy_by_hand());
    }
  }
  async function passOn() {
    try {
      // Nothing about the list, because some apps show the title to whoever gets the message.
      await navigator.share({ title: m.share_title(), url });
    } catch (error) {
      // Closing the menu without choosing an app also ends up here.
      if (!(error instanceof DOMException && error.name === "AbortError")) onStatus(m.share_failed());
    }
  }
  return (
    <div className="mt-6">
      <Field label={m.link_address()}>
        {(control) => (
          <input
            {...control}
            ref={input}
            readOnly
            value={url || m.loading_page()}
            onFocus={(event) => event.target.select()}
          />
        )}
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        {canShare && (
          <Button disabled={!url} onClick={() => void passOn()}>
            {m.share()}
          </Button>
        )}
        <Button
          look={canShare ? "secondary" : "primary"}
          disabled={!url}
          onClick={() => void copy()}
        >
          {m.copy_link()}
        </Button>
        <Button
          look="secondary"
          disabled={!url}
          aria-expanded={showsCode}
          onClick={() => setShowsCode(!showsCode)}
        >
          {m.qr_code()}
        </Button>
      </div>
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
    <div className="mt-6 border-t border-line pt-4">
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
        <Button ref={opener} look="quiet" className="-ml-2" onClick={ask}>
          {title}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}
