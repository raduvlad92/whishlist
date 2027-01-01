import { type FormEvent, useId, useLayoutEffect, useRef, useState } from "react";
import type { GuestWish, RecipientWish } from "../../shared/contracts.ts";
import { REPORT_REASONS, type ReportReason } from "../../shared/reports.ts";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { Field } from "../ui/Field.tsx";
import { useQuestion } from "../ui/Question.tsx";
import { report } from "./api.ts";

type Wish = GuestWish | RecipientWish;
type Props = {
  publicId: string;
  wishes: Wish[];
  disabled: boolean;
  onOutdated: () => Promise<void>;
};

/** For whatever nobody should have to see on a list. It comes last, because it is rarely needed. */
export function Report({ publicId, wishes, disabled, onOutdated }: Props) {
  const { asking, opener, ask, close } = useQuestion();
  const [isSent, setIsSent] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (isSent) thanks.current?.focus();
  }, [isSent]);

  return (
    <div className="mt-10">
      {isSent ? (
        <p ref={thanks} tabIndex={-1} className="py-2.5 font-medium">
          {m.report_sent()}
        </p>
      ) : asking ? (
        <ReportForm
          publicId={publicId}
          wishes={wishes}
          onSent={() => setIsSent(true)}
          onOutdated={onOutdated}
          onCancel={close}
        />
      ) : (
        <Button ref={opener} look="plain" className="-ml-2" disabled={disabled} onClick={ask}>
          {m.report_open()}
        </Button>
      )}
    </div>
  );
}

const reasons: Record<ReportReason, () => string> = {
  shop_link: m.report_shop_link,
  content: m.report_content,
  private: m.report_private,
};

type FormProps = Omit<Props, "disabled"> & { onSent: () => void; onCancel: () => void };

function ReportForm({ publicId, wishes, onSent, onOutdated, onCancel }: FormProps) {
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"reason" | "idea" | "failed" | "too_many" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
    // It opens at the end of the page, where little of it would be visible.
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const sold = wishes.filter(({ options }) => options.some(({ offers }) => offers.length > 0));
  const isAboutShop = reason === "shop_link";
  /** With a single idea, there is nothing to ask. */
  const idea = sold.length === 1 ? sold[0] : sold.find((wish) => wish.id === chosen);

  function refuse(missing: "reason" | "idea") {
    setProblem(missing);
    form.current?.querySelector<HTMLElement>(missing === "reason" ? "input" : "select")?.focus();
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!reason) return refuse("reason");
    if (isAboutShop && !idea) return refuse("idea");
    setBusy(true);
    setProblem(null);
    const wishId = isAboutShop ? idea!.id : null;
    const result = await report({ publicId, reason, wishId });
    setBusy(false);
    if (result.ok) return onSent();
    setProblem(result.code === "too_many" ? "too_many" : "failed");
    // The idea or the whole link is gone by now, and the page is about to say so.
    if (result.code === "unavailable") await onOutdated();
  }

  return (
    <form
      ref={form}
      noValidate
      aria-labelledby={id}
      className="max-w-xl rounded-md bg-surface p-5 shadow-sheet"
      onSubmit={(event) => void send(event)}
      onKeyDown={({ key }) => key === "Escape" && !busy && onCancel()}
    >
      <h2 ref={heading} id={id} tabIndex={-1} className="text-xl font-extrabold">
        {m.report_question()}
      </h2>
      <p className="mt-1 text-muted">{m.report_hint()}</p>
      <div role="radiogroup" aria-labelledby={id} className="mt-3 grid gap-2">
        {REPORT_REASONS.filter((each) => each !== "shop_link" || sold.length > 0).map((each) => (
          <Choice
            key={each}
            type="radio"
            name={id}
            title={reasons[each]()}
            checked={reason === each}
            onChange={() => {
              setReason(each);
              setProblem(null);
            }}
          />
        ))}
      </div>
      {isAboutShop && sold.length > 1 && (
        <div className="mt-4">
          <Field
            label={m.report_which()}
            error={problem === "idea" ? m.report_which_missing() : undefined}
          >
            {(control) => (
              <select
                {...control}
                value={idea ? chosen : ""}
                onChange={(event) => {
                  setChosen(event.target.value);
                  setProblem(null);
                }}
              >
                <option value="" disabled>
                  {m.report_pick()}
                </option>
                {sold.map((wish) => (
                  <option key={wish.id} value={wish.id}>
                    {wish.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
      {problem && problem !== "idea" && (
        <p role="alert" className="mt-3 font-medium">
          {explain[problem]()}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" look="secondary" busy={busy}>
          <Words isBusy={busy} busy={m.report_sending()}>{m.report_send()}</Words>
        </Button>
        <Button look="plain" className="-ml-2" busy={busy} onClick={onCancel}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}

const explain = {
  reason: m.report_missing,
  failed: m.report_failed,
  too_many: m.too_many,
};
