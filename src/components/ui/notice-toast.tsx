"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { toast, type ToastTone } from "./toast";

/**
 * Turns a notice in the URL into a toast, e.g. `?notice=saved` (with `param="notice"`) or `?deletedOk=1`
 * (without `param`: the first key of `messages` present in the URL). With `raw`, the URL value itself
 * is the message (e.g. `?error=…` from a server redirect). The notice is then removed from the address
 * bar (filters and paging stay) so a refresh does not show it again.
 */
export function NoticeToast({
  messages = {},
  param,
  raw,
  tone = "success",
}: {
  messages?: Record<string, string>;
  param?: string;
  raw?: boolean;
  tone?: ToastTone;
}) {
  const sp = useSearchParams();
  const key = param ? sp.get(param) : Object.keys(messages).find((k) => sp.has(k));
  const message = key ? (raw ? key : messages[key]) : undefined;

  useEffect(() => {
    if (!message) return;
    const url = new URL(window.location.href);
    if (param) url.searchParams.delete(param);
    else Object.keys(messages).forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    toast(tone, message);
    // `messages`, `param` and `tone` are fixed per page; a new notice in the URL re-runs this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, sp]);

  return null;
}
