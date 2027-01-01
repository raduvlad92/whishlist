import type {
  AdjustRequest,
  AskRequest,
  ChangeRequest,
  ErrorBody,
  ErrorCode,
  ListView,
  MailReply,
  MailRequest,
  MyGifts,
  NameRequest,
  PledgeRequest,
  PrivateLink,
  Receipt,
  RecoverRequest,
  ReportRequest,
  ReserveRequest,
} from "../../shared/contracts.ts";
import type { Language } from "../../shared/languages.ts";
import type { Next } from "../../shared/translations.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };

const TIMEOUT_MS = 20_000;

declare global {
  interface Window {
    /** What web/guest/early.js asked for before the app was here. */
    early?: { path: string; body: string | undefined; response: Promise<Response> };
  }
}

/** The answer to the very first request, if that is what the page has asked for already. */
function takeEarly(path: string, body: string | undefined) {
  const { early } = window;
  delete window.early;
  return early?.path === path && early.body === body ? early.response : undefined;
}

/** Any failure to get a clear answer becomes "temporary": we do not know what happened. */
async function call<T>(path: string, input?: unknown): Promise<Result<T>> {
  const body = input === undefined ? undefined : JSON.stringify(input);
  const send = () =>
    fetch(path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json", "X-Wishlist": "1" } : {},
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  try {
    const response = await (takeEarly(path, body) ?? send());
    const reply = await response.json();
    return response.ok
      ? { ok: true, data: reply as T }
      : { ok: false, code: (reply as ErrorBody).error.code };
  } catch {
    return { ok: false, code: "temporary" };
  }
}

// Without a language, the link and the browser decide. web/guest/early.js asks in the same way.
export const exchange = (publicId: string, secret: string, language?: Language) =>
  call<ListView>("/api/guest/exchange", { publicId, secret, language });
export const getList = (publicId: string, language?: Language) =>
  call<ListView>(`/api/guest/lists/${publicId}${language ? `?language=${language}` : ""}`);
/** Has ideas translated that are not in this language so far. */
export async function translate(publicId: string, language: Language): Promise<Next | null> {
  const path = `/api/guest/lists/${publicId}/translation`;
  const result = await call<{ next: Next }>(path, { language });
  return result.ok ? result.data.next : null;
}
export const getVersion = (publicId: string) =>
  call<{ marker: string }>(`/api/guest/lists/${publicId}/version`);
/** Confirms that an organiser wants to see their own list the way guests do. */
export const reveal = (publicId: string) => call<object>(`/api/guest/lists/${publicId}/reveal`, {});
export const reserve = (request: ReserveRequest) =>
  call<{ receipt: Receipt }>("/api/guest/reservations", request);
export const pledge = (request: PledgeRequest) =>
  call<{ receipt: Receipt }>("/api/guest/pledges", request);
export const getReceipts = (language: Language) =>
  call<MyGifts>(`/api/receipts?language=${language}`);
/** Makes a private link, with which another browser can manage this gift as well. */
export const issueLink = (receiptId: string) =>
  call<PrivateLink>(`/api/receipts/${receiptId}/recovery`, {});
/** Uses a private link. */
export const recover = (request: RecoverRequest) => call<object>("/api/recovery/exchange", request);
/** Everything about emails for one gift. */
export const changeMail = (receiptId: string, request: MailRequest) =>
  call<MailReply>(`/api/receipts/${receiptId}/mail`, request);
/** Asks for a private link by email without having the gift here. */
export const askForLink = (request: AskRequest) => call<object>("/api/recovery/request", request);
export const changeReceipt = (receiptId: string, request: ChangeRequest) =>
  call<{ receipt: Receipt }>(`/api/receipts/${receiptId}/change`, request);
export const leaveName = (receiptId: string, request: NameRequest) =>
  call<{ receipt: Receipt }>(`/api/receipts/${receiptId}/name`, request);
/** Says that something is wrong with a list. Sending it twice only counts it twice. */
export const report = (request: ReportRequest) => call<object>("/api/reports", request);
export const adjustPledge = (receiptId: string, request: AdjustRequest) =>
  call<{ receipt: Receipt }>(`/api/receipts/${receiptId}/pledge`, request);
