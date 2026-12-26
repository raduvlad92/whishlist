import type { MailSettings } from "./settings.ts";

/** The only file that knows which company delivers our emails. */

/** Less than the time that our Worker waits for us. */
const TIMEOUT_MS = 5_000;

export type Message = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Sending it twice with the same key within a day still delivers it once. */
  key: string;
};

export type Delivery = {
  /** "later" if trying again can help, also if we can't know whether it was delivered. */
  outcome: "sent" | "refused" | "later";
  /** The kind of problem, and never anything about the message. */
  problem: string | null;
};

/** Their names for problems with nothing but this moment, although the status says otherwise. */
const PASSING = ["concurrent_idempotent_requests", "resource_locked"];
/** A wrong key, a domain that is not ready or too many emails. Somebody can put these right. */
const OUR_PROBLEMS = [401, 403, 408, 429];

export async function deliver(
  { url, key: apiKey, from }: MailSettings,
  { key, to, ...content }: Message,
): Promise<Delivery> {
  let status: number;
  let name: unknown;
  try {
    const response = await fetch(`${url}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        from,
        to: [to],
        ...content,
        // So that nobody's holiday greeting comes back to us.
        headers: { "Auto-Submitted": "auto-generated" },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    if (response.ok) return { outcome: "sent", problem: null };
    ({ name } = (await response.json()) as { name?: unknown });
  } catch {
    return { outcome: "later", problem: "no_answer" };
  }
  const isName = typeof name === "string" && /^[a-z_]{1,50}$/.test(name);
  const problem = isName ? (name as string) : `http_${status}`;
  const canPass = status >= 500 || OUR_PROBLEMS.includes(status) || PASSING.includes(problem);
  return { outcome: canPass ? "later" : "refused", problem };
}
