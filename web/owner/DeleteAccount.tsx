import { useState } from "react";
import { useNavigate } from "react-router";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { useRemoveAccount } from "./auth.tsx";
import { discardDraft } from "./draft.ts";
import { forgetEverything } from "./leave.ts";
import { Notice } from "./Screen.tsx";

/** It says the same whether or not anything was chosen, because it must not be a hint. */
export function DeleteAccount() {
  const removeAccount = useRemoveAccount();
  const navigate = useNavigate();
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      if (await removeAccount()) {
        discardDraft();
        await forgetEverything();
        await navigate("/account/deleted", { replace: true, state: { goesOn: true } });
        return;
      }
      setProblem(m.delete_unconfirmed());
    } catch {
      // Whether or not it arrived, it can be repeated.
      setProblem(m.delete_failed());
    }
    setBusy(false);
    close();
  }

  return (
    <section aria-labelledby="delete" className="mt-5 rounded-md bg-surface p-5 shadow-sheet">
      <h2 id="delete" className="text-xl font-extrabold">
        {m.delete_title()}
      </h2>
      <p className="mt-1">{m.delete_body()}</p>
      {asking ? (
        <Question
          question={m.delete_account_question()}
          consequence={m.delete_account_consequence()}
          yes={busy ? m.deleting_account() : m.delete_account_yes()}
          no={m.delete_no()}
          busy={busy}
          onYes={() => void confirm()}
          onNo={close}
        />
      ) : (
        <Button
          ref={opener}
          look="plain"
          className="mt-2 -ml-2"
          onClick={() => {
            setProblem(null);
            ask();
          }}
        >
          {m.delete_account()}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}
