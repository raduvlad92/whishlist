import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { useDeleteSignIn } from "./auth.tsx";
import { Loading, Notice, Screen } from "./Screen.tsx";

/**
 * The end of an account. Its data is gone at this point, but the sign-in may still be there: for a
 * moment, or until they come back if something went wrong.
 */
export function DeletedPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const receipt = useQuery(api.owner.removal.unfinished, isAuthenticated ? {} : "skip");
  // The sign-in can be gone for a while before this page hears about it.
  const [isDone, setDone] = useState(false);
  if (isLoading) return <Loading />;
  if (isDone || !isAuthenticated) {
    return (
      <Screen key="deleted" title={m.deleted_title()} intro={m.deleted_body()}>
        <Link to="/" className={buttonStyle("secondary", "mt-6")}>
          {m.back_to_start()}
        </Link>
      </Screen>
    );
  }
  if (receipt === undefined) return <Loading />;
  // Someone who still has an account.
  if (receipt === null) return <Navigate to="/account" replace />;
  return <LastStep receipt={receipt} onDone={() => setDone(true)} />;
}

function LastStep({ receipt, onDone }: { receipt: string; onDone: () => void }) {
  const deleteSignIn = useDeleteSignIn();
  const report = useMutation(api.owner.removal.signInDeleted);
  const { state } = useLocation() as { state: { goesOn?: boolean } | null };
  const goesOn = state?.goesOn ?? false;
  const [busy, setBusy] = useState(goesOn);
  const [failed, setFailed] = useState(false);
  const hasStarted = useRef(false);

  async function finish() {
    setBusy(true);
    setFailed(false);
    try {
      await deleteSignIn();
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    onDone();
    // Only for our records. If it gets lost, somebody looks after it, see docs/deployment.md.
    await report({ receipt }).catch(() => undefined);
  }

  // They have just said that they want this, so there is nothing more to press.
  useEffect(() => {
    if (!goesOn || hasStarted.current) return;
    hasStarted.current = true;
    void finish();
  });

  return (
    <Screen title={m.last_step_title()} intro={m.last_step_body()}>
      <Button className="mt-6" busy={busy} onClick={() => void finish()}>
        <Words isBusy={busy} busy={m.deleting_sign_in()}>{m.delete_sign_in()}</Words>
      </Button>
      {failed && <Notice>{m.delete_failed()}</Notice>}
    </Screen>
  );
}
