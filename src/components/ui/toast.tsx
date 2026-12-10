"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * App-wide toast notifications (top right).
 * - success (green): something was saved, deleted, …
 * - warning (yellow): the user needs to fix something, e.g. "Check the highlighted fields."
 * - error (red): the action failed, e.g. the record no longer exists or the sign-in was refused.
 * Call `toast(...)` from any client component; `<Toaster />` (root layout) shows them.
 */
export type ToastTone = "success" | "warning" | "error";
type ToastItem = { id: number; tone: ToastTone; lines: string[] };

const SHOW_MS: Record<ToastTone, number> = { success: 5000, warning: 7000, error: 8000 };
const EXIT_MS = 250;
const MAX = 4;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function toast(tone: ToastTone, message: string | string[]) {
  const lines = (Array.isArray(message) ? message : [message]).filter(Boolean);
  if (!lines.length) return;
  // The same message twice in a row (e.g. Save clicked again) replaces the old one instead of stacking.
  items = [{ id: nextId++, tone, lines }, ...items.filter((t) => t.lines.join("\n") !== lines.join("\n"))].slice(0, MAX);
  emit();
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/**
 * Shows a form's `formError` as a toast after each submit: yellow when fields are highlighted
 * (the user can fix it), red otherwise (the action itself failed).
 */
export function useFormErrorToast(state: { formError?: string; errors?: Record<string, unknown> }) {
  useEffect(() => {
    if (!state.formError) return;
    toast(state.errors && Object.keys(state.errors).length ? "warning" : "error", state.formError);
  }, [state]);
}

const STYLES: Record<ToastTone, { box: string; icon: string; path: string; label: string }> = {
  success: { box: "border-green-ink/30 bg-green-soft text-green-ink", icon: "bg-green-ink", path: "M20 6 9 17l-5-5", label: "Success" },
  warning: { box: "border-warning-ink/30 bg-warning-soft text-warning-ink", icon: "bg-warning-ink", path: "M12 7v6M12 17h.01", label: "Warning" },
  error: { box: "border-danger-ink/30 bg-danger-soft text-danger-ink", icon: "bg-danger-ink", path: "M18 6 6 18M6 6l12 12", label: "Error" },
};

function ToastCard({ item }: { item: ToastItem }) {
  const [visible, setVisible] = useState(false);
  const s = STYLES[item.tone];

  useEffect(() => {
    const show = window.setTimeout(() => setVisible(true), 20);
    const hide = window.setTimeout(() => setVisible(false), SHOW_MS[item.tone]);
    const remove = window.setTimeout(() => dismiss(item.id), SHOW_MS[item.tone] + EXIT_MS);
    return () => [show, hide, remove].forEach((t) => window.clearTimeout(t));
  }, [item]);

  const close = () => {
    setVisible(false);
    window.setTimeout(() => dismiss(item.id), EXIT_MS);
  };

  return (
    <div
      role={item.tone === "success" ? "status" : "alert"}
      className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border p-4 shadow-[0_12px_32px_rgba(24,43,66,0.16)] transition-all duration-200 ease-out motion-reduce:transition-none ${s.box} ${
        visible ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
      }`}
    >
      <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white ${s.icon}`}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d={s.path} />
        </svg>
        <span className="sr-only">{s.label}:</span>
      </span>
      <div className="flex-1 pt-0.5 text-[12.5px] leading-relaxed font-medium">
        {item.lines.map((l) => <p key={l}>{l}</p>)}
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Close notification"
        className="-m-1 flex size-7 shrink-0 items-center justify-center rounded-md opacity-70 hover:bg-black/5 hover:opacity-100"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

const EMPTY: ToastItem[] = [];

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  const ref = useRef<HTMLDivElement>(null);

  // Pop-ups use <dialog showModal()>, which sits in the browser top layer above any z-index.
  // Showing the toasts as a popover (again on every change) puts them in the top layer, above an open pop-up.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.showPopover !== "function") return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (list.length) el.showPopover();
  }, [list]);

  return (
    <div
      ref={ref}
      popover="manual"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-4 bottom-auto z-[60] m-0 flex h-auto w-auto flex-col items-end gap-2 overflow-visible border-0 bg-transparent p-0 [&:not(:popover-open)]:hidden sm:left-auto sm:right-6 sm:top-6 sm:w-[384px]"
    >
      {list.map((t) => <ToastCard key={t.id} item={t} />)}
    </div>
  );
}
