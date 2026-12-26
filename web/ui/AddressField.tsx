import { type ReactNode, useRef } from "react";
import { type Language, LANGUAGE_IN_LINK } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";
import { Icon } from "./Icon.tsx";

/** Phones have a menu for passing things on to other apps. Most desktop browsers do not. */
const canShare = "share" in navigator;

/**
 * An address to pass on. The secret comes after the #, so browsers never send it, and `language`
 * is for the preview that chats show.
 */
export function addressToShare(path: string, secret: string, language: Language): string {
  const preview = language === "en" ? "" : `?${LANGUAGE_IN_LINK}=${language}`;
  return `${location.origin}${path}${preview}#${secret}`;
}

type Props = {
  label: string;
  hint?: string;
  /** Empty while it is still loading. */
  url: string;
  /** Beside something that matters more. */
  isExtra?: boolean;
  /** Called with what to tell whoever pressed a button. */
  onStatus: (status: string) => void;
  /** For an address that appears in place of whatever was pressed. */
  takesFocus?: boolean;
  /** More buttons. */
  children?: ReactNode;
};

/** The address of a link, with the ways to pass it on. */
export function AddressField({ label, hint, url, isExtra, onStatus, ...props }: Props) {
  const { takesFocus, children } = props;
  const main = isExtra ? "secondary" : "primary";
  const input = useRef<HTMLInputElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      onStatus(m.copied());
    } catch {
      input.current?.select();
      onStatus(m.copy_by_hand());
    }
  }
  async function passOn() {
    try {
      // Nothing about the list, because some apps show the title to whoever gets the message.
      await navigator.share({ title: m.share_title(), url });
    } catch (error) {
      // Closing the menu without choosing an app also ends up here.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        onStatus(m.share_failed());
    }
  }
  return (
    <div>
      <Field label={label} hint={hint}>
        {(control) => (
          <input
            {...control}
            ref={input}
            readOnly
            autoFocus={takesFocus}
            value={url || m.loading_page()}
            onFocus={(event) => event.target.select()}
          />
        )}
      </Field>
      <div className="mt-3 flex flex-wrap gap-3">
        {canShare && (
          <Button look={main} disabled={!url} onClick={() => void passOn()}>
            <Icon name="share" />
            {m.share()}
          </Button>
        )}
        <Button look={canShare ? "secondary" : main} disabled={!url} onClick={() => void copy()}>
          <Icon name="copy" />
          {m.copy_link()}
        </Button>
        {children}
      </div>
    </div>
  );
}
