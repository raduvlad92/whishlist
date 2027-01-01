import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { api } from "../../convex/_generated/api.js";
import type { Figure } from "../../shared/figures.ts";
import type { Attention } from "../../shared/health.ts";
import type { Pause } from "../../shared/pauses.ts";
import type { ReportReason } from "../../shared/reports.ts";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { explain } from "./refusals.ts";
import { Loading, NotFound, Notice, Screen } from "./Screen.tsx";

/**
 * For whoever looks after the app. Only in English, because these are not the people the app is
 * for. It never shows what is on a list, which the server does not even send.
 */
export default function SupportPage() {
  const desk = useQuery(api.support.desk.overview);
  if (desk === undefined) return <Loading />;
  return desk ? <Desk {...desk} /> : <NotFound />;
}

type DeskView = NonNullable<FunctionReturnType<typeof api.support.desk.overview>>;

const pauseNames: Record<Pause, string> = {
  everything: "Everything, for guests and organisers",
  links: "New links",
  accounts: "New accounts",
  pictures: "New pictures",
  shops: "Looking at the pages of shops",
  mail: "Emails to guests",
  translations: "Translating ideas",
};

const attentions: Record<Attention, string> = {
  paused: "Everything is switched off",
  allocation: "An idea may have been given to two people",
  exposure: "Something of one list is on a link of another",
  open_report: "Somebody reported a link",
  guest_errors: "Several requests failed within the last hour",
  overdue_jobs: "A scheduled job did not finish",
  deletion_stuck: "A deleted account still has data",
  sign_in_left: "A deleted account still has a sign-in",
  mail_failing: "Emails don’t get through, or there were too many for one day",
  shops_failing: "Most pages of a shop can’t be read any more",
};

const reasons: Record<ReportReason, string> = {
  shop_link: "A shop link looks fake or unsafe",
  content: "Something is offensive or against the law",
  private: "It shows something private",
};

const actions: Record<DeskView["log"][number]["action"], string> = {
  suspended: "Stopped a link",
  restored: "Opened a link again",
  dismissed: "Found nothing wrong with a link",
  retried: "Started a job",
  sign_in_removed: "Removed a left-over sign-in",
};

const JOBS = [
  { job: "retention", name: "Start the clean-up" },
  { job: "deletion", name: "Continue deletions" },
  { job: "consistency", name: "Check for contradictions" },
  { job: "figures", name: "Count missing days" },
] as const;

const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const time = (moment: number) => timeFormat.format(moment);

function Desk({ pauses, attention, reported, suspended, ...rest }: DeskView) {
  const { jobs, removals, failures, figures, log } = rest;
  const suspend = useMutation(api.support.desk.suspend);
  const dismiss = useMutation(api.support.desk.dismiss);
  const restore = useMutation(api.support.desk.restore);
  const retry = useMutation(api.support.desk.retry);
  const signInRemoved = useMutation(api.support.desk.signInRemoved);
  const [done, setDone] = useState("");
  const news = useRef<HTMLParagraphElement>(null);

  /** What was acted on is usually gone afterwards, so the focus goes to what happened. */
  const finish = (message: string) => {
    setDone(message);
    news.current?.focus();
  };

  return (
    <div lang="en">
      <Screen title="Support" intro="What is on people’s lists is never shown here.">
        <p ref={news} role="status" tabIndex={-1} className="font-bold text-accent not-empty:mt-3">
          {done}
        </p>

        <Section title="Needs attention" isEmpty={attention.length === 0} empty="Nothing.">
          {attention.map((name) => (
            <Row key={name}>{attentions[name]}</Row>
          ))}
        </Section>

        <Section title="Switched off" isEmpty={pauses.length === 0} empty="Nothing.">
          {pauses.map((pause) => (
            <Row key={pause}>{pauseNames[pause]}</Row>
          ))}
        </Section>

        <Section title="Reported links" isEmpty={reported.length === 0} empty="None are waiting.">
          {reported.map(({ publicId, reports }) => (
            <Row key={publicId}>
              <Code>{publicId}</Code>
              <ul className="mt-1">
                {reports.map(({ reason, hosts, times, firstAt, lastAt }) => (
                  <li key={`${reason} ${firstAt}`} className="mt-1.5">
                    <span className="font-bold">{reasons[reason]}</span>
                    {hosts.length > 0 && <span> · {hosts.join(", ")}</span>}
                    <span className="block text-muted">
                      {times === 1 ? time(lastAt) : `${times} times, last ${time(lastAt)}`}
                    </span>
                  </li>
                ))}
              </ul>
              <Action
                name="Stop this link"
                question="Stop this link?"
                consequence="Nobody can open it until you allow it again. Its organiser sees that it was stopped after a report."
                onConfirm={() => suspend({ publicId })}
                onDone={() => finish("The link is stopped.")}
              />
              <Action
                name="Nothing is wrong"
                onConfirm={() => dismiss({ publicId })}
                onDone={() => finish("The reports are closed, and the link still works.")}
              />
            </Row>
          ))}
        </Section>

        <Section
          title="Stopped links"
          isEmpty={suspended.length === 0}
          empty="None."
          footer={
            <StopByAddress
              onStop={(publicId) => suspend({ publicId })}
              onDone={() => finish("The link is stopped.")}
            />
          }
        >
          {suspended.map((publicId) => (
            <Row key={publicId}>
              <Code>{publicId}</Code>
              <Action
                name="Open it again"
                question="Let people open this link again?"
                consequence="It shows everything that its organiser has selected by now."
                onConfirm={() => restore({ publicId })}
                onDone={() => finish("The link works again.")}
              />
            </Row>
          ))}
        </Section>

        <Section
          title="Deleted accounts with something left"
          isEmpty={removals.length === 0}
          empty="None."
        >
          {removals.map(({ id, user, requestedAt, isErased }) => (
            <Row key={id}>
              <Code>{user}</Code>
              <p className="text-muted">Deleted on {time(requestedAt)}</p>
              {isErased ? (
                <Action
                  name="I removed the sign-in"
                  question="Is this user gone from Clerk?"
                  consequence="Afterwards, nothing here says any more that they have to be removed."
                  onConfirm={() => signInRemoved({ id })}
                  onDone={() => finish("The deletion is complete.")}
                />
              ) : (
                <p>Its data is still being deleted.</p>
              )}
            </Row>
          ))}
        </Section>

        <Section
          title="Scheduled jobs"
          isEmpty={jobs.length === 0}
          empty="None have run yet."
          footer={JOBS.map(({ job, name }) => (
            <Action
              key={job}
              name={name}
              onConfirm={() => retry({ job })}
              onDone={() => finish("The job has started.")}
            />
          ))}
        >
          {jobs.map(({ job, startedAt, finishedAt }) => (
            <Row key={job}>
              <span className="font-bold">{job}</span>
              <span className="block text-muted">
                Started {time(startedAt)}
                {finishedAt !== null && ` · last finished ${time(finishedAt)}`}
              </span>
            </Row>
          ))}
        </Section>

        <Section
          title="Failed requests"
          isEmpty={failures.length === 0}
          empty="None in the last two weeks."
          footer={<FindFailure />}
        >
          {failures.map((failure) => (
            <Row key={failure.requestId}>
              <FailedRequest {...failure} />
            </Row>
          ))}
        </Section>

        <Usage figures={figures} />

        <Section title="What was done here" isEmpty={log.length === 0} empty="Nothing yet.">
          {log.map(({ action, subject, operator, at }) => (
            <Row key={at}>
              <span className="font-bold">{actions[action]}</span>
              {subject && <Code>{subject}</Code>}
              <span className="block text-muted wrap-anywhere">
                {time(at)} · {operator}
              </span>
            </Row>
          ))}
        </Section>
      </Screen>
    </div>
  );
}

const figureNames: Record<Figure, string> = {
  accounts: "New organisers",
  lists: "New lists",
  ideas: "Ideas added",
  pastes: "Pastes of several links",
  pastedLinks: "Links pasted",
  pagesRead: "Pages of shops read",
  pagesFailed: "Pages of shops that could not be read",
  links: "Links created",
  linksOff: "Links turned off",
  visits: "Browsers opening a link",
  gifts: "Gifts chosen",
  pledges: "Contributions promised",
  conflicts: "Attempts made too late",
  bought: "Gifts marked as bought",
  pledgesChanged: "Contributions changed",
  released: "Choices given up",
  recovered: "Private links used",
  linksMailed: "Private links sent by email",
  reminders: "Reminders sent by email",
  reveals: "Looks at what was chosen",
  closed: "Lists closed",
};

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** Sums and no single days, because one of those could be about a single family. */
function Usage({ figures }: Pick<DeskView, "figures">) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-6 rounded-md bg-surface shadow-sheet">
      <h2 id={id} className="px-5 pt-3 pb-2 text-xl font-extrabold">
        How the app is used
      </h2>
      {figures ? (
        <>
          <p className="px-5 pb-3">{outcomeText(figures.outcome)}</p>
          <p className="px-5 pb-3">
            {comebackText(figures.comeback)}
            <span className="block text-muted">
              Your own lists and those of other operators are left out of everything here.
            </span>
          </p>
          <table className="w-full border-t border-line">
            <caption className="px-5 py-2.5 text-left text-muted">
              Everyone else together,{" "}
              {dayFormat.formatRange(new Date(figures.firstDay), new Date(figures.lastDay))}
            </caption>
            <thead>
              <tr className="text-right align-bottom">
                <td />
                <th scope="col" className="w-20 px-2 py-2 font-bold">
                  7 days
                </th>
                <th scope="col" className="w-22 py-2 pr-5 pl-2 font-bold">
                  28 days
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {(Object.keys(figureNames) as Figure[]).map((figure) => (
                <tr key={figure} className="text-right tabular-nums">
                  <th scope="row" className="py-2 pl-5 text-left font-normal">
                    {figureNames[figure]}
                  </th>
                  <td className="px-2 py-2">{figures.week[figure].toLocaleString("en-GB")}</td>
                  <td className="py-2 pr-5 pl-2">
                    {figures.month[figure].toLocaleString("en-GB")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="px-5 pb-4">Nothing is counted yet. That happens every night.</p>
      )}
    </section>
  );
}

type UsageView = NonNullable<DeskView["figures"]>;

function outcomeText({ shared, chosen }: UsageView["outcome"]) {
  if (shared === 0) {
    return "There is no newly shared list to judge. That takes a week from its first link.";
  }
  const share = Math.round((100 * chosen) / shared);
  return `${chosen} of ${shared} newly shared lists (${share}%) had something chosen from them within a week. The aim is 60%.`;
}

function comebackText({ organisers, returned }: UsageView["comeback"]) {
  if (organisers === 0) {
    return "There is no organiser to judge. That takes 30 days from when something was first chosen from a list of theirs.";
  }
  const share = Math.round((100 * returned) / organisers);
  return `${returned} of ${organisers} organisers (${share}%) added an idea to a list or started another one in the 30 days after something was first chosen from a list of theirs. The aim is 25%.`;
}

type SectionProps = {
  title: string;
  isEmpty: boolean;
  empty: string;
  footer?: ReactNode;
  children: ReactNode;
};

function Section({ title, isEmpty, empty, footer, children }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-6 rounded-md bg-surface shadow-sheet">
      <h2 id={id} className="px-5 pt-3 pb-2 text-xl font-extrabold">
        {title}
      </h2>
      {isEmpty ? (
        <p className="px-5 pb-4">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">{children}</ul>
      )}
      {footer && <div className="border-t border-line px-5 py-2">{footer}</div>}
    </section>
  );
}

const Row = ({ children }: { children: ReactNode }) => <li className="px-5 py-2.5">{children}</li>;
const Code = ({ children }: { children: string }) => (
  <code className="block text-sm wrap-anywhere">{children}</code>
);

type ActionProps = {
  name: string;
  /** Asked first, if there is one. */
  question?: string;
  consequence?: string;
  onConfirm: () => Promise<unknown>;
  onDone: () => void;
};

function Action({ name, question, consequence, onConfirm, onDone }: ActionProps) {
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm();
      close();
      onDone();
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
  }

  return (
    <>
      {asking && question ? (
        <Question
          question={question}
          consequence={consequence}
          yes="Yes"
          no="No"
          busy={busy}
          onYes={() => void confirm()}
          onNo={close}
        />
      ) : (
        <Button
          ref={opener}
          look="quiet"
          className="mr-3 -ml-2"
          busy={busy}
          onClick={question ? ask : () => void confirm()}
        >
          {name}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}

/** Only the part that says which link it is. Whatever opens the link is dropped right away. */
const publicIdIn = (text: string) =>
  /\/g\/([^/#?\s]+)/.exec(text)?.[1] ?? text.trim().split("#")[0]!;

type StopProps = { onStop: (publicId: string) => Promise<unknown>; onDone: () => void };

function StopByAddress({ onStop, onDone }: StopProps) {
  const [publicId, setPublicId] = useState("");
  return (
    <div className="py-2">
      <Field label="Address of a link" hint="To stop one that nobody has reported here.">
        {(control) => (
          <input
            {...control}
            value={publicId}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setPublicId(publicIdIn(event.target.value))}
          />
        )}
      </Field>
      {publicId && (
        <Action
          name="Stop it"
          question="Stop this link?"
          consequence="Nobody can open it until you allow it again. Its organiser sees that it was stopped after a report."
          onConfirm={() => onStop(publicId)}
          onDone={() => {
            setPublicId("");
            onDone();
          }}
        />
      )}
    </div>
  );
}

type Failure = DeskView["failures"][number];

const FailedRequest = ({ requestId, route, at }: Failure) => (
  <>
    <span className="font-bold wrap-anywhere">{route}</span>
    <Code>{requestId}</Code>
    <span className="text-muted">{time(at)}</span>
  </>
);

/** Looks up the ID that a failed request was answered with. */
function FindFailure() {
  const convex = useConvex();
  const [requestId, setRequestId] = useState("");
  const [found, setFound] = useState<Failure | string | null>(null);

  async function find(event: FormEvent) {
    event.preventDefault();
    if (!requestId) return;
    try {
      const failure = await convex.query(api.support.desk.failure, { requestId });
      setFound(failure ?? "No request with this ID failed within the last two weeks.");
    } catch (error) {
      setFound(explain(error));
    }
  }

  return (
    <form className="py-2" onSubmit={(event) => void find(event)}>
      <Field label="ID of a request">
        {(control) => (
          <input
            {...control}
            value={requestId}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setRequestId(event.target.value.trim())}
          />
        )}
      </Field>
      <Button type="submit" look="secondary" className="mt-3">
        Look it up
      </Button>
      <div role="status" className="not-empty:mt-3">
        {typeof found === "string" ? found : found && <FailedRequest {...found} />}
      </div>
    </form>
  );
}
