import { ConvexProviderWithAuth, useConvexAuth } from "convex/react";
import { type FormEvent, type ReactNode, useCallback, useMemo, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api.js";
import { Button } from "../ui/Button.tsx";
import { inputStyle } from "../ui/Field.tsx";
import { convex } from "./convex.ts";

/**
 * Stands in for Clerk on a developer's machine: type any name to be that person. The tokens come
 * from scripts/localSignIn.ts, which a deployed app does not have, and a production backend would
 * not accept them anyway.
 */
const NAME_KEY = "local-sign-in";
/** When that was, because some things need a sign-in from just now. */
const TIME_KEY = "local-sign-in-time";
/** Set by tests, to be someone who does not confirm that it is them. */
const REFUSES_KEY = "local-refuses";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function setName(name: string | null) {
  if (name === null) localStorage.removeItem(NAME_KEY);
  else {
    localStorage.setItem(NAME_KEY, name);
    confirmNow();
  }
  for (const listener of listeners) listener();
}

const confirmNow = () => localStorage.setItem(TIME_KEY, String(Date.now()));

async function newToken(name: string): Promise<string | null> {
  const minutesAgo = (Date.now() - Number(localStorage.getItem(TIME_KEY))) / 60_000;
  const query = new URLSearchParams({ name, minutesAgo: String(Math.floor(minutesAgo)) });
  const response = await fetch(`/__local/token?${query}`);
  return response.ok ? response.text() : null;
}

function useLocalAuth() {
  const name = useSyncExternalStore(subscribe, () => localStorage.getItem(NAME_KEY));
  const fetchAccessToken = useCallback(async () => {
    return name === null ? null : newToken(name);
  }, [name]);
  return useMemo(
    () => ({ isLoading: false, isAuthenticated: name !== null, fetchAccessToken }),
    [name, fetchAccessToken],
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={convex} useAuth={useLocalAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}

const currentToken = async () => {
  const name = localStorage.getItem(NAME_KEY);
  return name === null ? null : newToken(name);
};
export const useToken = () => currentToken;

const signOut = async () => setName(null);
export const useSignOut = () => signOut;
export const useDeleteSignIn = () => signOut;
export const useWho = () =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(NAME_KEY)) ?? undefined;

async function removeAccount(): Promise<boolean> {
  const remove = async () => {
    const token = await newToken(localStorage.getItem(NAME_KEY)!);
    return convex.action(api.owner.removal.remove, { token: token! });
  };
  if (await remove()) return true;
  // Clerk would ask for a code here.
  if (sessionStorage.getItem(REFUSES_KEY)) return false;
  confirmNow();
  return remove();
}
export const useRemoveAccount = () => removeAccount;

export function SignInForm() {
  const { isLoading } = useConvexAuth();
  const signIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setName(String(new FormData(event.currentTarget).get("name")));
  };
  if (isLoading) return null;
  return (
    <form onSubmit={signIn} className="mt-6 grid gap-4">
      <label className="grid gap-1 font-semibold">
        Local sign-in: any name
        <input name="name" required maxLength={40} className={inputStyle} />
      </label>
      <Button type="submit">Sign in</Button>
    </form>
  );
}
