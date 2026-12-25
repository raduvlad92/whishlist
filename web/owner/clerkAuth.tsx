import { ClerkFailed, ClerkProvider, SignIn, useAuth, useClerk } from "@clerk/react";
import { useConvexAuth } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ComponentProps, type ReactNode, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button } from "../ui/Button.tsx";
import { convex } from "./convex.ts";
import { Notice } from "./Screen.tsx";

/** As high as our own buttons and fields, so that a thumb can hit them. */
const tall = { minHeight: "2.75rem" };
type ClerkOptions = ComponentProps<typeof ClerkProvider>;
const appearance: ClerkOptions["appearance"] = {
  variables: {
    colorPrimary: "var(--color-accent)",
    colorPrimaryForeground: "var(--color-on-accent)",
    colorForeground: "var(--color-ink)",
    colorMutedForeground: "var(--color-muted)",
    colorBackground: "var(--color-surface)",
    colorDanger: "var(--color-danger)",
    fontFamily: "inherit",
    fontSize: "1rem",
  },
  elements: { formButtonPrimary: tall, socialButtonsBlockButton: tall, formFieldInput: tall },
};

/** Clerk's own texts, loaded once someone needs them. English is what Clerk already has. */
const clerkTexts = {
  en: async () => undefined,
  de: async () => (await import("@clerk/localizations/de-DE")).deDE,
  it: async () => (await import("@clerk/localizations/it-IT")).itIT,
  ro: async () => (await import("@clerk/localizations/ro-RO")).roRO,
};
function useClerkTexts() {
  const language = getLocale();
  const [texts, setTexts] = useState<ClerkOptions["localization"]>();
  useEffect(() => {
    let isCurrent = true;
    // Without them, the form is in English and still works.
    const load = clerkTexts[language]().catch(() => undefined);
    void load.then((loaded) => isCurrent && setTexts(loaded));
    return () => void (isCurrent = false);
  }, [language]);
  return texts;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const localization = useClerkTexts();
  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      signInUrl="/sign-in"
      afterSignOutUrl="/"
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      telemetry={false}
      appearance={appearance}
      localization={localization}
    >
      {/* Clerk's script comes from Clerk. Without it, every screen would go on loading forever. */}
      <ClerkFailed>
        <div className="mx-auto max-w-2xl px-4">
          <Notice>{m.sign_in_unavailable()}</Notice>
        </div>
      </ClerkFailed>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

export function useSignOut() {
  const { signOut } = useClerk();
  return useCallback(() => signOut(), [signOut]);
}

/** Signing in with Google leaves the page, so Clerk has to know where to go afterwards. */
export function SignInForm({ next }: { next: string }) {
  const { isSignedIn } = useAuth();
  const { isLoading } = useConvexAuth();
  const signOut = useSignOut();
  const loading = <p className="text-muted">{m.loading_page()}</p>;

  // Clerk knows this person and our backend refused them. Clerk's own form would send them on to
  // a screen that sends them straight back here.
  if (!isLoading && isSignedIn) {
    return (
      <Notice>
        <p>{m.sign_in_refused()}</p>
        <Button look="secondary" className="mt-3" onClick={() => void signOut()}>
          {m.sign_out()}
        </Button>
      </Notice>
    );
  }
  return (
    <div className="mt-6">
      {isLoading ? (
        loading
      ) : (
        <SignIn
          routing="hash"
          withSignUp
          forceRedirectUrl={next}
          signUpForceRedirectUrl={next}
          fallback={loading}
        />
      )}
    </div>
  );
}
