import { useState } from "react";
import type { Result } from "./api.ts";

/**
 * Sends a change and tracks whether we know what became of it. Without a clear answer it stays
 * "uncertain", and `retry` sends it again under the same request key. That can only confirm the
 * first try or complete it, never do it twice.
 */
export function useWrite<Request extends { requestKey: string }, Data>(
  send: (request: Request) => Promise<Result<Data>>,
  onAnswer: (result: Result<Data>) => void | Promise<void>,
) {
  const [pending, setPending] = useState<{
    request: Request;
    phase: "sending" | "uncertain";
  } | null>(null);

  async function run(request: Request) {
    setPending({ request, phase: "sending" });
    const result = await send(request);
    await onAnswer(result);
    const uncertain = !result.ok && result.code === "temporary";
    setPending(uncertain ? { request, phase: "uncertain" } : null);
  }

  return {
    pending,
    start: (input: Omit<Request, "requestKey">) =>
      run({ ...input, requestKey: crypto.randomUUID() } as Request),
    retry: () => (pending ? run(pending.request) : Promise.resolve()),
    /** For when the outcome became known in another way. */
    forget: () => setPending(null),
  };
}
