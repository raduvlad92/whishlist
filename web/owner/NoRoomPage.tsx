import { useConvexAuth } from "convex/react";
import { useState } from "react";
import { Link, Navigate } from "react-router";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { useDeleteSignIn } from "./auth.tsx";
import { Loading, Notice, Screen } from "./Screen.tsx";

/** For someone who signed in while nobody new can join. They have a sign-in, but no account. */
export function NoRoomPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const deleteSignIn = useDeleteSignIn();
  // The sign-in can be gone for a while before this page hears about it.
  const [isDone, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setBusy(true);
    setFailed(false);
    try {
      await deleteSignIn();
      setDone(true);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (isDone) {
    return (
      <Screen key="deleted" title={m.address_deleted()}>
        <Link to="/" className={buttonStyle("secondary", "mt-6")}>
          {m.back_to_start()}
        </Link>
      </Screen>
    );
  }
  if (isLoading) return <Loading />;
  // While it is being deleted, this is good news.
  if (!isAuthenticated && !busy) return <Navigate to="/" replace />;
  return (
    <Screen title={m.no_room_title()} intro={m.no_room_body()}>
      {/* Leads on to the list they have started, if there is one. */}
      <Link to="/" className={buttonStyle("primary", "mt-6")}>
        {m.try_again()}
      </Link>
      <p className="mt-8">{m.no_room_address()}</p>
      <Button look="quiet" className="mt-1 -ml-2" busy={busy} onClick={() => void remove()}>
        <Words isBusy={busy} busy={m.deleting_sign_in()}>{m.delete_sign_in()}</Words>
      </Button>
      {failed && <Notice>{m.delete_failed()}</Notice>}
    </Screen>
  );
}
