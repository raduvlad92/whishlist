import type { ErrorBody } from "../shared/contracts.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../shared/serviceToken.ts";
import type { Env } from "./env.ts";

const TIMEOUT_MS = 8_000;

const REFUSALS = [400, 401, 404, 409, 429] as const;
type RefusalStatus = (typeof REFUSALS)[number];
const isRefusal = (status: number): status is RefusalStatus =>
  (REFUSALS as readonly number[]).includes(status);

export type ConvexReply<T> =
  | { status: 200; body: T }
  | { status: RefusalStatus; code: string }
  /** If this is "temporary", we do not know whether the call took effect. */
  | { status: 503; code: "paused" | "temporary" };

/** Calls one of the routes in convex/http.ts. */
export async function callConvex<T>(
  env: Env,
  path: string,
  payload: unknown,
  /** The sign-in of the organiser who is asking. Convex checks it, and we only pass it on. */
  authorization?: string,
): Promise<ConvexReply<T>> {
  const body = JSON.stringify(payload);
  const key = { id: env.SERVICE_KEY_ID, secret: env.SERVICE_KEY_SECRET };
  let response: Response;
  let reply: unknown;
  try {
    response = await fetch(env.CONVEX_SITE_URL + path, {
      method: "POST",
      headers: {
        [SERVICE_TOKEN_HEADER]: await signServiceToken(key, path, body),
        "Content-Type": "application/json",
        ...(authorization && { Authorization: authorization }),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    reply = await response.json();
  } catch {
    return { status: 503, code: "temporary" };
  }
  const { status } = response;
  if (status === 200) return { status, body: reply as T };
  const code = (reply as Partial<ErrorBody>).error?.code;
  // If our own credentials are wrong, that is nobody else's problem.
  const isOurFault = status === 401 && code !== "signed_out";
  if (code && !isOurFault && isRefusal(status)) return { status, code };
  if (code === "paused" && status === 503) return { status, code };
  console.error(JSON.stringify({ event: "convex_call_failed", path, status }));
  return { status: 503, code: "temporary" };
}
