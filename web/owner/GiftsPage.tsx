import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { isOpen, KEPT_AFTER_CLOSING } from "../../shared/lists.ts";
import { giftIn } from "../../shared/translations.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Coverage } from "../ui/Coverage.tsx";
import { Goal } from "../ui/Goal.tsx";
import { Parcel } from "../ui/Parcel.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { regionalLocale } from "../ui/language.ts";
import { useReader } from "../ui/translation.ts";
import { amountOf } from "../ui/words.ts";
import { formatDay } from "./dates.ts";
import { Missing } from "./ListPage.tsx";
import { useLook } from "./Look.tsx";
import { type ReadList, useReadList } from "./reading.ts";
import { explain, refusalOf } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";

type Overview = NonNullable<FunctionReturnType<typeof api.coordination.gifts.review>>[number];
type Taken = Overview["taken"][number];

const DAY = 24 * 60 * 60 * 1000;

/**
 * What guests chose. The one page that can spoil the surprise, so it asks on every visit and
 * fetches nothing before that.
 */
export function GiftsPage() {
  const { listId } = useParams();
  const list = useReadList(listId!);
  const count = useMutation(api.coordination.gifts.reveal);
  const [agreed, setAgreed] = useState(false);
  useLook(list?.theme);
  if (list === undefined) return <Loading />;
  if (list === null) return <Missing />;
  const back = `/lists/${list.id}`;
  const show = () => {
    setAgreed(true);
    // Nobody has to wait for that, or to know if it fails.
    count({ listId: list.id }).catch(() => undefined);
  };
  return (
    <Screen title={m.chosen_title()} back={{ to: back, label: list.title }}>
      {agreed ? (
        <Gifts list={list} />
      ) : (
        <section aria-labelledby="spoiler" className="mt-5">
          <h2 id="spoiler" className="text-lg font-bold">
            {m.chosen_question()}
          </h2>
          <p className="mt-1">{m.chosen_spoiler()}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {/* Nobody can forget what they have seen, so the way out is what stands out. */}
            <Link to={back} className={buttonStyle()}>
              {m.chosen_keep()}
            </Link>
            <Button look="secondary" onClick={show}>
              {m.chosen_show()}
            </Button>
          </div>
        </section>
      )}
    </Screen>
  );
}

const isTaken = ({ taken }: Overview) => taken.length > 0;
/** A part of a contribution does not complete it, and neither does one of three. */
const isCovered = ({ progress, copies, taken }: Overview) =>
  progress ? progress.missing.amountMinor === 0 : taken.length >= (copies === "any" ? 1 : copies);
const isLate = ({ taken }: Overview) => taken.some((gift) => gift.isLate);

function Gifts({ list }: { list: ReadList }) {
  const answer = useQuery(api.coordination.gifts.review, { listId: list.id });
  const read = useReader(list.translated);
  const overview = answer?.map((wish) => ({
    ...wish,
    title: read(wish.title),
    taken: wish.taken.map((gift) => giftIn(read, { ...gift, terms: [] })),
  }));
  // An object, because the same text can be news twice.
  const [news, setNews] = useState<{ text: string } | null>(null);
  // What was pressed is gone afterwards, first the button that asked for this page.
  const top = useRef<HTMLDivElement>(null);
  const isLoaded = answer !== undefined;
  useLayoutEffect(() => {
    if (isLoaded) top.current?.focus();
  }, [isLoaded, news]);
  if (!isLoaded) return <p className="mt-5 text-lg text-muted">{m.loading_page()}</p>;

  const listed = (overview ?? []).filter(({ withdrawn }) => !withdrawn);
  const row = (wish: Overview) => (
    <Row
      key={wish.id}
      wish={wish}
      canCancel={isOpen(list) && !wish.withdrawn}
      onNews={(text) => setNews({ text })}
    />
  );
  return (
    <>
      <div ref={top} tabIndex={-1} className="mt-5 rounded-md bg-surface p-5 shadow-sheet">
        {news && <p className="mb-3 font-bold text-accent">{news.text}</p>}
        {listed.length === 0 ? (
          <p>{m.no_ideas_left()}</p>
        ) : (
          <Coverage
            covered={listed.filter(isCovered).length}
            total={listed.length}
            complete={m.chosen_all()}
          />
        )}
        <Names list={list} overview={overview ?? []} />
      </div>
      <Group title={m.chosen_late()} hint={m.chosen_late_hint()}>
        {listed.filter(isLate).map(row)}
      </Group>
      <Group title={m.chosen_so_far()}>
        {listed.filter((wish) => isTaken(wish) && !isLate(wish)).map(row)}
      </Group>
      <Group title={m.chosen_free()}>{listed.filter((wish) => !isTaken(wish)).map(row)}</Group>
      <Group title={m.chosen_withdrawn()} hint={m.chosen_withdrawn_hint()}>
        {(overview ?? []).filter(({ withdrawn }) => withdrawn).map(row)}
      </Group>
    </>
  );
}

/** Says until when guests' names are there, or why they are not there any more. */
function Names({ list, overview }: { list: ReadList; overview: Overview[] }) {
  if (list.closedAt === null) return null;
  const taken = overview.flatMap((wish) => wish.taken);
  const end = list.closedAt + KEPT_AFTER_CLOSING;
  // The day before, because on the last one they may already be gone in the morning.
  const text = taken.some(({ name }) => name)
    ? m.names_until({ date: formatDay(end - DAY, regionalLocale()) })
    : taken.length > 0 && end <= Date.now() && m.names_deleted();
  return text && <p className="mt-4">{text}</p>;
}

function Group(props: { title: string; hint?: string; children: ReactNode[] }) {
  const id = useId();
  if (props.children.length === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="text-2xl font-extrabold">
        {props.title}
      </h2>
      {props.hint && <p className="mt-0.5 text-muted">{props.hint}</p>}
      <ul className="mt-3 divide-y divide-line rounded-md bg-surface shadow-sheet">
        {props.children}
      </ul>
    </section>
  );
}

type RowProps = {
  wish: Overview;
  canCancel: boolean;
  /** What became of it, once that is settled. */
  onNews: (text: string) => void;
};

function Row({ wish, canCancel, onNews }: RowProps) {
  const { title, progress, copies, taken } = wish;
  const count = taken.length;
  return (
    <li className="flex gap-4 px-4 py-3">
      {isCovered(wish) && <Parcel className="mt-1 size-11" />}
      <div className="min-w-0 flex-1">
        <h3 className="text-lg leading-snug font-bold long-words">{title}</h3>
        {copies !== 1 && (
          <p>
            {copies !== "any"
              ? m.copies_taken({ count, total: copies })
              : count > 0
                ? m.copies_taken_any({ count })
                : m.wanted_any()}
          </p>
        )}
        {progress && <Goal progress={progress} />}
        {progress || copies !== 1 || count > 1 ? (
          <ul className="mt-2 divide-y divide-line border-t border-line empty:hidden">
            {taken.map((gift, index) =>
              progress ? (
                <Pledge key={gift.id} pledge={gift} {...{ title, canCancel, onNews }} />
              ) : (
                <li key={gift.id} className="py-2 has-[[role=group]]:pb-4">
                  <Gift gift={gift} number={index + 1} {...{ wish, canCancel, onNews }} />
                </li>
              ),
            )}
          </ul>
        ) : (
          taken[0] && <Gift gift={taken[0]} {...{ wish, canCancel, onNews }} />
        )}
      </div>
    </li>
  );
}

/** What one guest took on. With several of them, the number tells two without a name apart. */
function Gift(props: RowProps & { gift: Taken; number?: number }) {
  const { wish, gift, number, canCancel, onNews } = props;
  const { title, kind } = wish;
  const { name, optionLabel, state, wishTitle } = gift;
  const done = kind === "experience" ? m.state_arranged() : m.state_bought();
  const details = [optionLabel, state === "bought" ? done : m.state_reserved()];
  return (
    <>
      <p className="wrap-anywhere">{details.filter(Boolean).join(" · ")}</p>
      {name && <p className="wrap-anywhere">{m.gift_from({ name })}</p>}
      {wishTitle !== title && (
        <p className="text-muted wrap-anywhere">{m.chosen_as({ title: wishTitle })}</p>
      )}
      {state === "reserved" && canCancel && (
        <Cancel
          gift={gift}
          title={number ? `${title}, ${name ?? number}` : title}
          action={m.free_it()}
          question={m.free_question()}
          consequence={name ? m.free_consequence_named({ name }) : m.free_consequence()}
          yes={m.free_yes()}
          no={m.free_no()}
          done={m.freed({ title })}
          onNews={onNews}
        />
      )}
    </>
  );
}

type PledgeProps = Omit<RowProps, "wish"> & { pledge: Taken; title: string };

function Pledge({ pledge, title, canCancel, onNews }: PledgeProps) {
  const amount = amountOf(pledge.amount!);
  const from = pledge.name && m.gift_from({ name: pledge.name });
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 py-1 has-[[role=group]]:pb-4">
      <p className="py-2 wrap-anywhere">
        <span className="font-bold">{amount}</span> {from}
      </p>
      {canCancel && (
        <Cancel
          gift={pledge}
          title={[title, amount, pledge.name].filter(Boolean).join(", ")}
          action={m.cancel_pledge()}
          question={m.cancel_pledge_question({ amount })}
          consequence={m.cancel_pledge_consequence()}
          yes={m.cancel_pledge_yes()}
          no={m.cancel_pledge_no()}
          done={m.pledge_cancelled({ amount })}
          onNews={onNews}
        />
      )}
    </li>
  );
}

type CancelProps = {
  gift: Taken;
  /** What it is about, for people who can't see where the button is. */
  title: string;
  action: string;
  question: string;
  consequence: string;
  yes: string;
  no: string;
  done: string;
  onNews: (text: string) => void;
};

/** Ends what a guest took on, after saying what to do first. */
function Cancel({ gift, title, action, done, onNews, ...question }: CancelProps) {
  const cancel = useMutation(api.coordination.gifts.cancel);
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await cancel({ commitmentId: gift.id, revision: gift.revision });
      onNews(done);
    } catch (error) {
      setBusy(false);
      close();
      // Such as when the guest marked it as bought just now. This button may be gone by then.
      if (refusalOf(error) === "conflict") onNews(m.receipt_changed());
      else setProblem(explain(error));
    }
  }

  return (
    <>
      {asking ? (
        <Question {...question} busy={busy} onYes={() => void confirm()} onNo={close} />
      ) : (
        <Button
          ref={opener}
          look="plain"
          className="-ml-2"
          aria-label={m.choose_option({ action, option: title })}
          onClick={ask}
        >
          {action}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}
