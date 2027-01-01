import { useCallback, useEffect, useRef, useState } from "react";
import type { Picture } from "../../shared/pictures.ts";
import { useToken } from "./auth.tsx";
import { upload } from "./pictures.ts";
import { explain } from "./refusals.ts";

const TIMEOUT_MS = 60_000;
const idle = { isBusy: false, isDone: false, problem: null as string | null };

/** A picture on its way to us. Whoever chose it can go on with the form meanwhile. */
export function useUpload(onDone: (picture: Picture) => void) {
  const getToken = useToken();
  const [status, setStatus] = useState(idle);
  const current = useRef<{ controller: AbortController; result: Promise<Picture> } | null>(null);

  const stop = useCallback(() => {
    current.current?.controller.abort();
    current.current = null;
    setStatus(idle);
  }, []);
  // Whoever leaves the form gives the picture up as well.
  useEffect(() => stop, [stop]);

  /** Choosing another one replaces the one that is still on its way. */
  const follow = (bring: (signal: AbortSignal) => Promise<Picture>) => {
    stop();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const result = bring(controller.signal);
    const started = { controller, result };
    current.current = started;
    setStatus({ ...idle, isBusy: true });
    const end = (changed: Partial<typeof idle>) => {
      clearTimeout(timer);
      if (current.current !== started) return false;
      current.current = null;
      setStatus({ ...idle, ...changed });
      return true;
    };
    result.then(
      (picture) => end({ isDone: true }) && onDone(picture),
      (error) => end({ problem: explain(error) }),
    );
  };

  return {
    status,
    stop,
    /** For one that comes from somewhere else than this device. */
    follow,
    start: (file: File) => follow((signal) => upload(file, getToken, signal)),
    /** The one that is on its way, if any. Fails if the upload does. */
    pending: () => current.current?.result ?? null,
  };
}

export type Upload = ReturnType<typeof useUpload>;
