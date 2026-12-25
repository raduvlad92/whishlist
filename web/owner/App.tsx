import { useConvexAuth, useMutation } from "convex/react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { LanguagePicker } from "../ui/LanguagePicker.tsx";
import { SignInForm, useSignOut } from "./auth.tsx";
import { forgetBrowser, recogniseBrowser } from "./browser.ts";
import { Archive } from "./Archive.tsx";
import { CopyListPage } from "./CopyListPage.tsx";
import { CopyPage } from "./CopyPage.tsx";
import { Home } from "./Home.tsx";
import { LinkEditor } from "./LinkEditor.tsx";
import { LinkPage } from "./LinkPage.tsx";
import { ListPage } from "./ListPage.tsx";
import { ListSettings } from "./ListSettings.tsx";
import { Lists } from "./Lists.tsx";
import { OnlyOpen } from "./OnlyOpen.tsx";
import { PastePage } from "./PastePage.tsx";
import { PrivateIdeaPage } from "./PrivateIdeaPage.tsx";
import { PrivateIdeas } from "./PrivateIdeas.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { OrderPage } from "./OrderPage.tsx";
import { Loading, Screen } from "./Screen.tsx";
import { forgetAllViews } from "./views.ts";
import { WishPage } from "./WishPage.tsx";

export function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route element={<SignedIn />}>
          <Route path="/lists" element={<Lists />} />
          <Route path="/lists/archive" element={<Archive />} />
          <Route path="/lists/:listId" element={<ListPage />} />
          <Route path="/lists/:listId/copy" element={<CopyListPage />} />
          <Route path="/lists/:listId" element={<OnlyOpen />}>
            <Route path="edit" element={<ListSettings />} />
            <Route path="links/new" element={<LinkEditor />} />
            <Route path="links/:shareId" element={<LinkPage />} />
            <Route path="links/:shareId/edit" element={<LinkEditor />} />
            <Route path="order" element={<OrderPage />} />
            <Route path="paste" element={<PastePage />} />
            <Route path="paste/:batchId" element={<ReviewPage />} />
            <Route path="wishes/new" element={<WishPage />} />
            <Route path="wishes/:wishId" element={<WishPage />} />
          </Route>
          <Route path="/private" element={<PrivateIdeas />} />
          <Route path="/private/new" element={<PrivateIdeaPage />} />
          <Route path="/private/:ideaId" element={<PrivateIdeaPage />} />
          <Route path="/private/:ideaId/copy" element={<CopyPage />} />
        </Route>
        <Route
          path="*"
          element={<Screen title={m.not_found_title()} intro={m.not_found_body()} />}
        />
      </Routes>
      <footer className="mx-auto max-w-2xl px-4 pb-8">
        <div className="-ml-2">
          <LanguagePicker />
        </div>
      </footer>
    </>
  );
}

function Header() {
  const { isAuthenticated } = useConvexAuth();
  const ensure = useMutation(api.owner.account.ensure);
  const register = useMutation(api.owner.account.rememberBrowser);
  const signOut = useSignOut();
  useEffect(() => {
    if (isAuthenticated) {
      void recogniseBrowser(async (digest) => {
        await ensure();
        await register({ digest });
      });
    }
  }, [isAuthenticated, ensure, register]);
  return (
    <header className="mx-auto flex max-w-2xl items-center justify-between px-4 pt-4">
      <Link
        to={isAuthenticated ? "/lists" : "/"}
        className="inline-flex min-h-11 items-center font-display text-lg font-bold"
      >
        {m.app_name()}
      </Link>
      {isAuthenticated && (
        <Button
          look="quiet"
          className="-mr-2"
          onClick={() => {
            forgetAllViews();
            void forgetBrowser().then(signOut);
          }}
        >
          {m.sign_out()}
        </Button>
      )}
    </header>
  );
}

function SignIn() {
  const { isAuthenticated } = useConvexAuth();
  const { state } = useLocation() as { state: { next?: string } | null };
  // Remembered, because the steps of signing in are addresses of their own.
  const [next] = useState(state?.next ?? "/lists");
  if (isAuthenticated) return <Navigate to={next} replace />;
  return (
    <Screen title={m.sign_in_title()} intro={m.sign_in_body()}>
      <SignInForm next={next} />
      <Link to="/" className={buttonStyle("quiet", "mt-4 -ml-2")}>
        {m.back_to_start()}
      </Link>
    </Screen>
  );
}

function SignedIn() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { pathname } = useLocation();
  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Navigate to="/sign-in" state={{ next: pathname }} replace />;
  return (
    <WithAccount>
      <Outlet />
    </WithAccount>
  );
}

/** Creates the account on someone's first visit, so that every screen inside can rely on it. */
function WithAccount({ children }: { children: ReactNode }) {
  const ensure = useMutation(api.owner.account.ensure);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void ensure().then(() => setReady(true));
  }, [ensure]);
  return ready ? children : <Loading />;
}
