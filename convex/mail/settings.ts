import { derive, seal, type SealingKeys, unseal } from "../../shared/sealing.ts";
import { env } from "../_generated/server";
import { isPaused } from "../lib/pauses.ts";

export type MailSettings = { url: string; key: string; from: string; app: string };

/** Null while nobody can be sent anything: it was never set up, or it is switched off. */
export function mailSettings(): MailSettings | null {
  const { RESEND_KEY: key, MAIL_FROM: from, APP_URL: app, RESEND_URL } = env;
  if (!key || !from || !app || isPaused("mail")) return null;
  return { url: RESEND_URL ?? "https://api.resend.com", key, from, app };
}

/**
 * Addresses are only ever stored encrypted. Whoever gets hold of a backup can't read them without
 * the keys, which are not in it.
 */
const keys = () => JSON.parse(env.LINK_KEYS) as SealingKeys;
const PURPOSE = "contact";

export const sealAddress = (address: string) => seal(keys(), PURPOSE, address);
export const unsealAddress = (sealed: string) => unseal(keys(), PURPOSE, sealed);

/** The same address always gives the same value, so that we can count without knowing it. */
export const recipientOf = (address: string) => derive(keys(), `mail-recipient:${address}`);

/**
 * The secret of the private link in an email. Trying again has to send exactly the same text, and
 * this way we need not store it anywhere for that.
 */
export const secretOf = (mailId: string) => derive(keys(), `mail-link:${mailId}`);
