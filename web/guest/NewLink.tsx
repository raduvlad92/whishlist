import { useLayoutEffect, useRef, useState } from "react";
import type { AskRequest } from "../../shared/contracts.ts";
import { readReference } from "../../shared/mail.ts";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { MessagePage } from "../ui/Page.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { askForLink } from "./api.ts";
import { EmailField, useEmail } from "./EmailField.tsx";
import { MyGiftsLink } from "./MyGiftsLink.tsx";

type Props = {
  /** From the address of the page, or null if they have to look it up. */
  reference: string | null;
  /** They came through a private link that doesn't work any more. */
  hasEnded?: boolean;
};

/**
 * For somebody who left an address with a gift and can't get at it any more. The page never says
 * whether we know the address, because anybody could be asking.
 */
export function NewLink({ reference: known, hasEnded = false }: Props) {
  const email = useEmail();
  const { asking, opener, ask, close } = useQuestion();
  const [typed, setTyped] = useState("");
  const [isReferenceWrong, setIsReferenceWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const referenceInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => heading.current?.focus(), []);
  useLayoutEffect(() => {
    if (done) answer.current?.focus();
  }, [done]);

  /** Everything we need, or null after saying what is wrong with it. */
  function read() {
    setProblem(null);
    const reference = known ?? readReference(typed);
    setIsReferenceWrong(!reference);
    const address = email.read();
    if (address && !reference) referenceInput.current?.focus();
    return address && reference ? { address, reference } : null;
  }

  async function send(action: AskRequest["action"]) {
    const input = read();
    if (!input) return;
    setBusy(true);
    const result = await askForLink({ ...input, action });
    setBusy(false);
    if (result.ok) return setDone(action === "send" ? m.ask_sent() : m.ask_forgotten());
    if (result.code === "invalid") return email.refuse();
    setProblem(problems[result.code]?.() ?? m.ask_failed());
  }

  return (
    <MessagePage
      title={m.my_gifts()}
      headingRef={heading}
      heading={hasEnded ? m.private_link_ended_title() : m.ask_title()}
      body={hasEnded ? m.ask_ended_body() : m.ask_body()}
    >
      {done ? (
        <p ref={answer} tabIndex={-1} className="mt-4 font-medium">
          {done}
        </p>
      ) : (
        <form
          noValidate
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && !asking) void send("send");
          }}
        >
          <EmailField email={email} />
          {!known && (
            <Field
              label={m.ask_reference()}
              hint={m.ask_reference_hint()}
              error={isReferenceWrong ? m.ask_reference_wrong() : undefined}
            >
              {(control) => (
                <input
                  {...control}
                  ref={referenceInput}
                  value={typed}
                  maxLength={20}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    setIsReferenceWrong(false);
                  }}
                />
              )}
            </Field>
          )}
          {problem && (
            <p role="alert" className="font-medium">
              {problem}
            </p>
          )}
          {asking ? (
            <Question
              question={m.ask_forget_question()}
              consequence={m.ask_forget_body()}
              yes={m.ask_forget_yes()}
              busy={busy}
              onYes={() => void send("forget")}
              onNo={close}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button type="submit" busy={busy}>
                <Words isBusy={busy} busy={m.mail_sending()}>{m.ask_send()}</Words>
              </Button>
              <Button
                ref={opener}
                look="plain"
                className="-ml-2"
                busy={busy}
                onClick={() => read() && ask()}
              >
                {m.mail_forget()}
              </Button>
            </div>
          )}
        </form>
      )}
      <div className="mt-3">
        <MyGiftsLink />
      </div>
    </MessagePage>
  );
}

const problems: Record<string, () => string> = {
  too_many: m.too_many,
  mail_paused: m.ask_paused,
  paused: m.paused_body,
};
