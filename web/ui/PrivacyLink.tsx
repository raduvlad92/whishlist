import { m } from "../paraglide/messages.js";
import { buttonStyle } from "./Button.tsx";
import { contact } from "./contact.ts";

/** The page is an app of its own, so this is not a link of any router. */
export const PrivacyLink = ({ className = "" }: { className?: string }) =>
  contact && (
    <a href="/privacy" className={buttonStyle("plain", className)}>
      {m.privacy_title()}
    </a>
  );
