import { useCallback, useEffect, useRef, useState } from "react";
import type { ListView, Receipt } from "../../shared/contracts.ts";
import type { Language } from "../../shared/languages.ts";
import { getLocale } from "../paraglide/runtime.js";
import { ownLanguage, suggestLanguage } from "../ui/language.ts";
import { useTranslating } from "../ui/translation.ts";
import { rememberList } from "./lastList.ts";
import { exchange, getList, getVersion, type Result, reveal, translate } from "./api.ts";

const POLL_MS = 10_000;

export type ListState =
  | { status: "loading" | "unavailable" | "incomplete" | "failed" | "paused" | "own_list" }
  | { status: "ready"; list: ListView };

/** Opens the link and keeps what it shows up to date while the page is visible. */
export function useList(publicId: string) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  /** True when the last check failed, so what is on screen may be out of date. */
  const [stale, setStale] = useState(false);
  const shown = useRef<{ marker: string; language: Language } | null>(null);

  const show = useCallback((list: ListView) => {
    shown.current = { marker: list.marker, language: list.translation.language };
    rememberList({ publicId, theme: list.theme });
    suggestLanguage(list.language);
    setState({ status: "ready", list });
    setStale(false);
  }, [publicId]);

  const open = useCallback(async () => {
    setState({ status: "loading" });
    const secret = location.hash.slice(1);
    const result: Result<ListView> = secret
      ? await exchange(publicId, secret, ownLanguage())
      : await getList(publicId, ownLanguage());
    // Keep the secret in the address until it has been used, so that trying again still works.
    if (secret && (result.ok || !["temporary", "paused", "own_list"].includes(result.code))) {
      history.replaceState(null, "", location.pathname);
    }
    if (result.ok) show(result.data);
    else if (result.code === "temporary") setState({ status: "failed" });
    else if (result.code === "paused" || result.code === "own_list") {
      setState({ status: result.code });
    } else if (!secret || result.code === "invalid") setState({ status: "incomplete" });
    else setState({ status: "unavailable" });
  }, [publicId, show]);

  const refresh = useCallback(async () => {
    const result = await getList(publicId, getLocale());
    if (result.ok) show(result.data);
    else if (result.code === "temporary") setStale(true);
    else if (result.code === "paused" || result.code === "own_list") {
      setState({ status: result.code });
    } else setState({ status: "unavailable" });
  }, [publicId, show]);

  const openOwnList = useCallback(async () => {
    setState({ status: "loading" });
    await reveal(publicId);
    // Finds out by itself if that did not work.
    await open();
  }, [publicId, open]);

  const checking = useRef(false);
  const check = useCallback(async () => {
    if (checking.current || document.hidden) return;
    checking.current = true;
    const result = await getVersion(publicId);
    const isSame = result.ok && result.data.marker === shown.current?.marker;
    if (!isSame || shown.current?.language !== getLocale()) await refresh();
    else setStale(false);
    checking.current = false;
  }, [publicId, refresh]);

  /** Shows what the server just confirmed at once, without depending on another request. */
  const applyReceipt = useCallback((wishId: string, receipt: Receipt) => {
    setState((current) => {
      if (current.status !== "ready" || current.list.role !== "guest") return current;
      const wishes = current.list.wishes.map((wish) => {
        if (wish.id !== wishId) return wish;
        const progress = receipt.pledge?.progress ?? wish.progress;
        return receipt.state === "released"
          ? { ...wish, progress, status: "available" as const }
          : { ...wish, progress, status: "mine" as const, receipt };
      });
      return { status: "ready", list: { ...current.list, wishes } };
    });
  }, []);

  const applyUnlisted = useCallback((receipt: Receipt) => {
    setState((current) => {
      if (current.status !== "ready" || current.list.role !== "guest") return current;
      const unlistedGifts = current.list.unlistedGifts.map((old) =>
        old.id === receipt.id ? receipt : old,
      );
      return { status: "ready", list: { ...current.list, unlistedGifts } };
    });
  }, []);

  useEffect(() => {
    void open();
    // Opening a second link for the same list only changes the part after the #.
    const onHashChange = () => {
      if (location.hash.length > 1) void open();
    };
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, [open]);

  /** Brings only other words for what is there, so it is no reason to lock anything if it fails. */
  const showTranslation = useCallback(async () => {
    const result = await getList(publicId, getLocale());
    if (result.ok) show(result.data);
    return result.ok;
  }, [publicId, show]);
  const translation = state.status === "ready" ? state.list.translation : null;
  const isTranslating = useTranslating(
    translation,
    useCallback((language: Language) => translate(publicId, language), [publicId]),
    showTranslation,
  );
  // They chose another language, or the one of the link is different now.
  const wanted = getLocale();
  const language = translation?.language ?? wanted;
  useEffect(() => {
    if (language !== wanted) void refresh();
  }, [language, wanted, refresh]);

  const ready = state.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(check, POLL_MS);
    addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [ready, check]);

  return {
    state,
    stale,
    isTranslating,
    open,
    openOwnList,
    check,
    refresh,
    applyReceipt,
    applyUnlisted,
  };
}
