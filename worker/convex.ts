import { signServiceToken } from "../shared/serviceToken.ts";
import type { Env } from "./env.ts";

const TIMEOUT_MS = 8_000;

export type ConvexReply<T> =
  | { status: 200; body: T }
  | { status: 400 | 404 | 409; code: string }
  /** We do not know whether the call took effect. */
  | { status: 503 };

/** Calls one of the guest routes in convex/http.ts. */
export async function callConvex<T>(env: Env, path: string, payload: unknown): Promise<ConvexReply<T>> {
  const body = JSON.stringify(payload);
  const key = { id: env.SERVICE_KEY_ID, secret: env.SERVICE_KEY_SECRET };
  let response: Response;
  let reply: unknown;
  try {
    response = await fetch(env.CONVEX_SITE_URL + path, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await signServiceToken(key, path, body)}`,
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    reply = await response.json();
  } catch {
    return { status: 503 };
  }
  const { status } = response;
  if (status === 200) return { status, body: reply as T };
  if (status === 400 || status === 404 || status === 409) {
    return { status, code: (reply as { error: { code: string } }).error.code };
  }
  // Includes 401, which means our own credentials are wrong. That is never the guest's problem.
  console.error(JSON.stringify({ event: "convex_call_failed", path, status }));
  return { status: 503 };
}
