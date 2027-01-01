import { useState } from "react";
import type { PrivateLink, Receipt } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AddressField } from "../ui/AddressField.tsx";
import { Button } from "../ui/Button.tsx";
import { regionalLocale } from "../ui/language.ts";
import { addressToShare } from "../ui/passOn.ts";
import { issueLink } from "./api.ts";
import { ByMail } from "./ByMail.tsx";

/** A private link always ends within a day, so the day of the week says enough. */
const timeOf = (moment: number) =>
  new Intl.DateTimeFormat(regionalLocale(), {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(moment);

type Props = {
  receipt: Receipt;
  onChanged: (receipt: Receipt) => void;
  onOutdated: () => Promise<void>;
};

/**
 * Only this browser can prove that the gift is this guest's. For everyone who may want to continue
 * somewhere else, there is a private link. After the list was closed there is nothing to continue.
 */
export function WayBack(props: Props) {
  const { readOnly, mail } = props.receipt;
  if (!readOnly) return <Ways {...props} />;
  // Their address is theirs to delete all the same.
  return mail.contact && <ByMail {...props} />;
}

function Ways(props: Props) {
  const { mail } = props.receipt;
  const [link, setLink] = useState<PrivateLink | null>(null);
  const [busy, setBusy] = useState(false);
  /** Null until there can be something to say, because every gift has one of these. */
  const [status, setStatus] = useState<string | null>(null);

  async function getLink() {
    setBusy(true);
    setStatus("");
    const result = await issueLink(props.receipt.id);
    setBusy(false);
    if (result.ok) {
      setLink(result.data);
      if (link) setStatus(m.private_link_replaced());
    } else setStatus(result.code === "too_many" ? m.too_many() : m.private_link_failed());
  }

  return (
    <div className="mt-4 border-t border-line pt-3">
      {link ? (
        <AddressField
          label={m.private_link()}
          hint={m.private_link_ends({ time: timeOf(link.expiresAt) })}
          url={addressToShare("/my-gifts", link.secret, getLocale())}
          isExtra
          takesFocus
          onStatus={setStatus}
        />
      ) : (
        // With an address they can come back from anywhere, and the page says how.
        !(mail.isOn && mail.contact) && <p className="text-muted">{m.same_browser()}</p>
      )}
      {status !== null && (
        <p role="status" className="mt-3 font-medium empty:mt-0">
          {status}
        </p>
      )}
      {link && <p className="mt-3 text-muted">{m.private_link_advice()}</p>}
      <div className="mt-1 -ml-2 flex flex-wrap items-center gap-x-2">
        <ByMail {...props} />
        <Button look="quiet" busy={busy} onClick={() => void getLink()}>
          {link ? m.private_link_again() : m.private_link_get()}
        </Button>
      </div>
    </div>
  );
}
