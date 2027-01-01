import { useMutation, useQuery } from "convex/react";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Progress } from "../../shared/contracts.ts";
import { amountText, parseAmount } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { regionalLocale } from "../ui/language.ts";
import { amountOf } from "../ui/words.ts";
import { FormFooter } from "./FormParts.tsx";
import { amendKept } from "./kept.ts";
import { Missing, type OwnWish } from "./ListPage.tsx";
import { useReadList } from "./reading.ts";
import { Loading, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { amountProblem, type Draft, draftOf } from "./wishForm.ts";

/**
 * Changes the target of a contribution that has been shared. The new one can't be lower than what
 * was pledged, which would give that total away. So this always says so first, in the same words,
 * and only then asks the server about it.
 */
export function TargetPage() {
  const { listId, wishId } = useParams();
  const list = useReadList(listId!);
  const [agreed, setAgreed] = useState(false);
  const progress = useQuery(api.coordination.targets.review, agreed ? { wishId: wishId! } : "skip");
  if (list === undefined) return <Loading />;
  const wish = list?.wishes.find(({ id }) => id === wishId);
  if (wish?.kind !== "contribution" || progress === null) return <Missing />;
  const back = `/lists/${listId}/wishes/${wishId}`;
  return (
    <Screen title={m.change_target()} back={{ to: back, label: wish.title }}>
      {!agreed ? (
        <section aria-labelledby="spoiler" className="mt-5">
          <h2 id="spoiler" className="text-lg font-bold">
            {m.target_question()}
          </h2>
          <p className="mt-1">{m.target_spoiler()}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => setAgreed(true)}>{m.show_total()}</Button>
            <Link to={back} className={buttonStyle("secondary")}>
              {m.cancel()}
            </Link>
          </div>
        </section>
      ) : progress === undefined ? (
        <p className="mt-5 text-lg text-muted">{m.loading_page()}</p>
      ) : (
        <TargetForm wish={wish} progress={progress} back={back} />
      )}
    </Screen>
  );
}

type FormProps = { wish: OwnWish; progress: Progress; back: string };

function TargetForm({ wish, progress: { target, missing }, back }: FormProps) {
  const navigate = useNavigate();
  const change = useMutation(api.coordination.targets.change);
  const [text, setText] = useState(() => amountText(target, regionalLocale()));
  // The button that asked for it is gone.
  const total = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => total.current?.focus(), []);
  const pledged = { ...target, amountMinor: target.amountMinor - missing.amountMinor };
  const amountMinor = parseAmount(text);
  const isTooLow = amountMinor !== null && amountMinor < pledged.amountMinor;
  const error = isTooLow
    ? m.target_too_low({ amount: amountOf(pledged) })
    : text.trim()
      ? amountProblem(text)
      : m.target_missing();
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(!error, async () => {
    if (!amountMinor) return false;
    // Somebody pledged just now. The total above changes by itself, and so does the message.
    if ((await change({ wishId: wish.id, amountMinor })) === "too_low") return false;
    // What is still unsaved about the idea has nothing to do with this.
    amendKept<Draft>(draftOf(wish), (draft) => ({
      ...draft,
      revision: draft.revision === wish.revision ? wish.revision + 1 : draft.revision,
    }));
    void navigate(back, { replace: true });
  });
  return (
    <form ref={form} onSubmit={submit} noValidate className="mt-5 grid gap-6">
      <p ref={total} tabIndex={-1} className="text-lg font-bold">
        {pledged.amountMinor === 0
          ? m.nothing_pledged()
          : m.pledged_so_far({ amount: amountOf(pledged) })}
      </p>
      <AmountField
        label={m.target_in({ currency: target.currency })}
        error={showErrors ? error : undefined}
        value={text}
        onChange={setText}
      />
      <p className="text-muted">{m.target_effect()}</p>
      <FormFooter {...status} onReload={dismissConflict} back={back} />
    </form>
  );
}
