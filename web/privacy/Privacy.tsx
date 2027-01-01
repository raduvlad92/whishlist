import type { ReactNode } from "react";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { contact } from "../ui/contact.ts";
import { Icon } from "../ui/Icon.tsx";
import { regionalLocale } from "../ui/language.ts";
import { Page } from "../ui/Page.tsx";

/** When what it says last changed. */
const UPDATED = "2027-01-02";

/** Most people come from a list. Apps for chats show a page without any way back of their own. */
const BackLink = () => (
  <a
    href="/"
    className={buttonStyle("quiet", "-ml-3")}
    onClick={(event) => {
      if (history.length < 2) return;
      event.preventDefault();
      history.back();
    }}
  >
    <Icon name="back" />
    {m.back()}
  </a>
);

/**
 * What the app does with people's data, for guests and organisers alike. Whoever changes what is
 * stored, for how long, or who gets it, has to change this page too.
 */
export function Privacy() {
  const date = new Date(`${UPDATED}T12:00`);
  const updated = new Intl.DateTimeFormat(regionalLocale(), { dateStyle: "long" }).format(date);
  return (
    <Page title={m.privacy_title()}>
      <div className="mx-auto max-w-2xl">
        <BackLink />
        <h1 className="text-3xl font-extrabold">{m.privacy_title()}</h1>
        <p className="mt-1 text-lg text-muted">{m.privacy_intro()}</p>
        <section className="mt-6 rounded-md bg-surface p-5 shadow-sheet">
          <h2 className="text-xl font-extrabold">{m.privacy_contact()}</h2>
          {contact && (
            <address className="mt-2 not-italic">
              <span className="font-bold">{contact.name}</span>
              <span className="block whitespace-pre-line">{contact.address}</span>
              <a
                href={`mailto:${contact.email}`}
                className="inline-flex min-h-11 items-center font-bold text-accent underline underline-offset-4 wrap-anywhere"
              >
                {contact.email}
              </a>
            </address>
          )}
          <p>{m.privacy_contact_body()}</p>
        </section>

        <Part title={m.privacy_guest()}>
          <p>{m.privacy_guest_cookie()}</p>
          <p>{m.privacy_guest_choice()}</p>
          <p>{m.privacy_guest_extras()}</p>
          <p>{m.privacy_guest_end()}</p>
        </Part>
        <Part title={m.privacy_owner()}>
          <p>{m.privacy_owner_keeps()}</p>
          <p>{m.privacy_owner_shows()}</p>
          <p>{m.privacy_owner_end()}</p>
        </Part>
        <Part title={m.privacy_person()}>
          <p>{m.privacy_person_body()}</p>
        </Part>
        <Part title={m.privacy_services()}>
          <p>{m.privacy_services_intro()}</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-accent">
            <Service name="Convex">{m.privacy_convex()}</Service>
            <Service name="Cloudflare">{m.privacy_cloudflare()}</Service>
            <Service name="Clerk">{m.privacy_clerk()}</Service>
            <Service name="Resend">{m.privacy_resend()}</Service>
          </ul>
          <p>{m.privacy_translation()}</p>
          <p>{m.privacy_transfers()}</p>
          <p>{m.privacy_others()}</p>
        </Part>
        <Part title={m.privacy_cookies()}>
          <p>{m.privacy_cookies_body()}</p>
          <p>{m.privacy_device()}</p>
        </Part>
        <Part title={m.privacy_technical()}>
          <p>{m.privacy_address()}</p>
          <p>{m.privacy_failures()}</p>
          <p>{m.privacy_reports()}</p>
          <p>{m.privacy_backups()}</p>
          <p>{m.privacy_figures()}</p>
        </Part>
        <Part title={m.privacy_rights()}>
          <p>{m.privacy_rights_body()}</p>
          <p>{m.privacy_rights_guest()}</p>
          <p>{m.privacy_rights_authority()}</p>
          <p>{m.privacy_rights_basis()}</p>
        </Part>
        <p className="mt-8 text-muted">{m.privacy_updated({ date: updated })}</p>
      </div>
    </Page>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-2xl font-extrabold text-balance">{title}</h2>
      <div className="mt-2 space-y-3 text-lg leading-relaxed">{children}</div>
    </section>
  );
}

const Service = ({ name, children }: { name: string; children: ReactNode }) => (
  <li>
    <strong>{name}</strong> {children}
  </li>
);
