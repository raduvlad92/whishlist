import { ConvexProviderWithAuth, useConvexAuth } from "convex/react";
import { type FormEvent, type ReactNode, useCallback, useMemo, useSyncExternalStore } from "react";
import { Button } from "../ui/Button.tsx";
import { inputStyle } from "../ui/Field.tsx";
import { convex } from "./convex.ts";

/**
 * Stands in for Clerk on a developer's machine: type any name to be that person. The tokens come
 * from scripts/localSignIn.ts, which a deployed app does not have, and a production backend would
 * not accept them anyway.
 */
const NAME_KEY = "local-sign-in";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function setName(name: string | null) {
  if (name === null) localStorage.removeItem(NAME_KEY);
  else localStorage.setItem(NAME_KEY, name);
  for (const listener of listeners) listener();
}

function useLocalAuth() {
  const name = useSyncExternalStore(subscribe, () => localStorage.getItem(NAME_KEY));
  const fetchAccessToken = useCallback(async () => {
    if (name === null) return null;
    const response = await fetch(`/__local/token?name=${encodeURIComponent(name)}`);
    return response.ok ? response.text() : null;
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

const signOut = async () => setName(null);
export const useSignOut = () => signOut;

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
