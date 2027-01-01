import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { MailRequest, Receipt } from "../../shared/contracts.ts";
import { showReference } from "../../shared/mail.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, Words } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { regionalLocale } from "../ui/language.ts";
import { useQuestion } from "../ui/Question.tsx";
import { changeMail } from "./api.ts";
import { EmailField, useEmail } from "./EmailField.tsx";

const dayOf = (moment: number) =>
  new Intl.DateTimeFormat(regionalLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(moment);

type Props = {
  receipt: Receipt;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
};

/**
 * The private link and a reminder by email. Nobody has to leave an address, so this is a single
 * button until somebody wants to.
 */
export function ByMail({ receipt, onChanged, onOutdated }: Props) {
  const { isOn, canRemind, contact } = receipt.mail;
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  /** What became of the last press. An object, because the same can happen twice. */
  const [news, setNews] = useState<{ text: string; hasAddress?: boolean } | null>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // Whatever was pressed is often gone by then.
  useLayoutEffect(() => {
    if (news) line.current?.focus();
  }, [news]);

  /** What went wrong, or null. */
  async function change(
    request: MailRequest,
    describe: (receipt: Receipt) => string,
  ): Promise<string | null> {
    setBusy(true);
    const result = await changeMail(receipt.id, request);
    setBusy(false);
    if (result.ok) {
      const { receipt: changed, state } = result.data;
      const typed = request.action === "leave" ? request.address : null;
      const address = typed ?? changed.mail.contact?.address ?? "";
      onChanged(changed);
      if (request.action === "leave") close();
      setNews(
        state
          ? { text: becameOf[state]({ address }), hasAddress: true }
          : { text: describe(changed) },
      );
      return null;
    }
    if (result.code === "unavailable") {
      await onOutdated();
      return null;
    }
    const isMail = request.action === "leave" || request.action === "send";
    return problems[result.code]?.() ?? (isMail ? m.mail_uncertain() : m.save_failed());
  }

  async function press(request: MailRequest, describe: (receipt: Receipt) => string) {
    const problem = await change(request, describe);
    if (problem) setNews({ text: problem });
  }
  const asked = () => ({ language: getLocale(), requestKey: crypto.randomUUID() });

  if (asking) {
    return (
      <MailForm
        canRemind={canRemind}
        busy={busy}
        onSend={(address, remind) =>
          change({ action: "leave", address, remind, ...asked() }, () => "")
        }
        onCancel={close}
      />
    );
  }
  const said = news && (
    <p ref={line} tabIndex={-1} className="font-medium wrap-anywhere">
      {news.text}
    </p>
  );
  if (!contact) {
    return (
      <>
        {isOn && (
          <Button ref={opener} look="quiet" onClick={ask}>
            {m.mail_get()}
          </Button>
        )}
        {said && <Below>{said}</Below>}
      </>
    );
  }
  const { address, reference, remindAt } = contact;
  const isPlanned = remindAt !== null && remindAt > Date.now();
  const reminder = isPlanned ? m.mail_reminder_on({ day: dayOf(remindAt) }) : null;
  const canSend = isOn && !receipt.readOnly;
  return (
    <Below>
      {said}
      {!news?.hasAddress && <p className="wrap-anywhere">{m.mail_known({ address })}</p>}
      {canSend && (
        <p className="text-muted">{m.mail_reference({ reference: showReference(reference) })}</p>
      )}
      {reminder && reminder !== news?.text && <p>{reminder}</p>}
      <div className="-mt-1 -ml-2 flex flex-wrap items-center gap-x-2">
        {canSend && (
          <Button
            look="quiet"
            busy={busy}
            onClick={() => void press({ action: "send", ...asked() }, () => "")}
          >
            {m.mail_again()}
          </Button>
        )}
        {canRemind && (
          <Button
            look="quiet"
            busy={busy}
            onClick={() =>
              void press({ action: "remind", on: true }, ({ mail }) =>
                mail.contact?.remindAt
                  ? m.mail_reminder_on({ day: dayOf(mail.contact.remindAt) })
                  : m.mail_reminder_none(),
              )
            }
          >
            {m.mail_remind_me()}
          </Button>
        )}
        {isPlanned && (
          <Button
            look="plain"
            busy={busy}
            onClick={() =>
              void press({ action: "remind", on: false }, () => m.mail_reminder_none())
            }
          >
            {m.mail_reminder_off()}
          </Button>
        )}
        <Button
          look="plain"
          busy={busy}
          onClick={() => void press({ action: "forget" }, () => m.mail_forgotten())}
        >
          {m.mail_forget()}
        </Button>
      </div>
    </Below>
  );
}

/** In a row of buttons, everything longer has a line of its own. */
const Below = ({ children }: { children: ReactNode }) => (
  <div className="mt-2 ml-2 grid basis-full gap-2">{children}</div>
);

const becameOf = { sent: m.mail_sent, waiting: m.mail_waiting, failed: m.mail_refused };
const problems: Record<string, () => string> = {
  invalid: m.mail_invalid,
  too_many: m.too_many,
  too_many_mails: m.mail_limit,
  mail_paused: m.mail_paused,
  paused: m.paused_body,
};

type FormProps = {
  canRemind: boolean;
  busy: boolean;
  /** Answers with what went wrong. */
  onSend: (address: string, remind: boolean) => Promise<string | null>;
  onCancel: () => void;
};

function MailForm({ canRemind, busy, onSend, onCancel }: FormProps) {
  const email = useEmail();
  const [remind, setRemind] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useLayoutEffect(() => email.input.current?.focus(), [email.input]);

  async function send() {
    setProblem(null);
    const address = email.read();
    if (address) setProblem(await onSend(address, remind && canRemind));
  }
  return (
    <form
      noValidate
      className="mt-2 ml-2 grid basis-full gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void send();
      }}
      onKeyDown={({ key }) => key === "Escape" && !busy && onCancel()}
    >
      <EmailField email={email} hint={m.mail_hint()} />
      {canRemind && (
        <Choice
          type="checkbox"
          title={m.mail_remind()}
          hint={m.mail_remind_hint()}
          checked={remind}
          onChange={() => setRemind(!remind)}
        />
      )}
      {problem && (
        <p role="alert" className="font-medium">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" look="secondary" busy={busy}>
          <Words isBusy={busy} busy={m.mail_sending()}>{m.mail_send()}</Words>
        </Button>
        <Button look="plain" className="-ml-2" busy={busy} onClick={onCancel}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}
