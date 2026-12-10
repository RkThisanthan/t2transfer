"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { parisNow } from "@/lib/paris-time";
import { Icon } from "./icon";

// Date and time picker for journey times (Paris wall-clock). Submits "YYYY-MM-DDTHH:mm" in a hidden input
// named `name`, the same format as the browser's datetime-local input it replaces.

type Props = {
  id: string;
  name: string;
  defaultValue?: string;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
  /** Only future dates and times can be picked (Paris time). A saved past value is still shown. */
  futureOnly?: boolean;
};

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "2026-12-05T22:30", "2026-12-05 22:30:00" → { date: "2026-12-05", time: "22:30" } */
function parse(v?: string) {
  const m = v?.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  return { date: m?.[1] ?? null, time: m?.[2] ?? null };
}

function label(date: string | null, time: string | null) {
  if (!date) return null;
  const [y, mo, d] = date.split("-").map(Number);
  const day = new Date(y, mo - 1, d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return time ? `${day} · ${time}` : `${day} · choose a time`;
}

function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={dir === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  );
}

export function DateTimePicker({ id, name, defaultValue, invalid, describedBy, placeholder = "Select date and time", futureOnly = false }: Props) {
  const initial = parse(defaultValue);
  const [date, setDate] = useState<string | null>(initial.date);
  const [time, setTime] = useState<string | null>(initial.time);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [view, setView] = useState(() => {
    const base = initial.date ? new Date(`${initial.date}T00:00`) : new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);
  const minuteRef = useRef<HTMLDivElement>(null);

  const now = parisNow(); // "YYYY-MM-DD HH:mm"
  const today = now.slice(0, 10);
  const [hour, minute] = time ? time.split(":") : [null, null];
  const isPast = (d: string | null, t: string | null) => futureOnly && !!d && (d < today || (d === today && !!t && t <= now.slice(11)));
  const dayDisabled = (d: string) => futureOnly && d < today;
  const hourDisabled = (h: string) => futureOnly && !!date && (date < today || (date === today && h < now.slice(11, 13)));
  const minuteDisabled = (m: string) => isPast(date, `${hour ?? "00"}:${m}`);
  const atCurrentMonth = futureOnly && view.year * 12 + view.month <= Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  // Keep an exact minute from existing data (e.g. 22:37) selectable next to the 5-minute steps.
  const minutes = minute && !MINUTES.includes(minute) ? [...MINUTES, minute].sort() : MINUTES;

  // 6 weeks, Monday first, including the days of the previous and next month.
  const days = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { key: ymd(d), day: d.getDate(), inMonth: d.getMonth() === view.month };
    });
  }, [view]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Show the selected hour and minute when the panel opens.
  useEffect(() => {
    if (!open) return;
    for (const list of [hourRef.current, minuteRef.current]) {
      const selected = list?.querySelector<HTMLElement>("[aria-pressed='true']");
      if (list && selected) list.scrollTop = selected.offsetTop - list.clientHeight / 2 + selected.clientHeight / 2;
    }
  }, [open]);

  const toggle = () => {
    if (!open && triggerRef.current) {
      // Open towards the left when there is no room on the right (e.g. the last form column).
      const rect = triggerRef.current.getBoundingClientRect();
      setAlignRight(rect.left + 464 > window.innerWidth - 16);
    }
    setOpen((o) => !o);
  };

  const moveMonth = (delta: number) =>
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });

  const pickDate = (key: string) => {
    setDate(key);
    if (isPast(key, time)) setTime(null); // e.g. 08:00 chosen first, then today after 08:00
    const [y, m] = key.split("-").map(Number);
    if (y !== view.year || m - 1 !== view.month) setView({ year: y, month: m - 1 });
  };

  const text = label(date, time);
  const title = new Date(view.year, view.month, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const cell = "flex h-9 items-center justify-center rounded-lg text-[12.5px] transition-colors";

  return (
    <div ref={rootRef} className="relative">
      <input type="hidden" name={name} value={date && time ? `${date}T${time}` : ""} />
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`flex h-[46px] w-full items-center gap-2.5 rounded-lg border bg-white px-3 text-left text-[13px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${invalid ? "border-danger" : open ? "border-brand ring-2 ring-brand/20" : "border-line"}`}
      >
        <Icon name="calendar-days" size={18} />
        <span className={`min-w-0 flex-1 truncate ${text ? "text-ink" : "text-muted"}`}>{text ?? placeholder}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose date and time"
          className={`absolute top-full z-30 mt-2 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-4 rounded-xl border border-line bg-white p-4 shadow-xl sm:w-[29rem] ${alignRight ? "right-0" : "left-0"}`}
        >
          <div className="flex flex-col gap-4 sm:flex-row">
            {/* Calendar */}
            <div className="min-w-0 flex-1">
              <div className="mb-3 flex items-center justify-between">
                <button type="button" onClick={() => moveMonth(-1)} disabled={atCurrentMonth} aria-label="Previous month" className="flex size-8 items-center justify-center rounded-lg text-ink hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent">
                  <ChevronIcon dir="left" />
                </button>
                <p className="text-[13px] font-semibold text-ink" aria-live="polite">{title}</p>
                <button type="button" onClick={() => moveMonth(1)} aria-label="Next month" className="flex size-8 items-center justify-center rounded-lg text-ink hover:bg-canvas">
                  <ChevronIcon dir="right" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {WEEKDAYS.map((w) => (
                  <span key={w} className="flex h-7 items-center justify-center text-[11px] font-semibold text-muted">{w}</span>
                ))}
                {days.map((d) => {
                  const selected = d.key === date;
                  const disabled = dayDisabled(d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => pickDate(d.key)}
                      disabled={disabled}
                      aria-pressed={selected}
                      aria-label={new Date(`${d.key}T00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                      className={`${cell} disabled:cursor-not-allowed ${
                        selected
                          ? "bg-brand font-semibold text-white"
                          : disabled
                            ? "text-muted/40 line-through decoration-muted/40"
                          : d.key === today
                            ? "font-semibold text-brand-dark ring-1 ring-brand ring-inset hover:bg-brand-soft"
                            : d.inMonth
                              ? "text-ink hover:bg-canvas"
                              : "text-muted/60 hover:bg-canvas"
                      }`}
                    >
                      {d.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time */}
            <div className="flex shrink-0 flex-col gap-2 border-line sm:border-l sm:pl-4">
              <p className="text-[11.5px] font-semibold text-ink">Time <span className="font-normal text-muted">· Paris</span></p>
              <div className="flex gap-2">
                {[
                  {
                    ref: hourRef,
                    list: HOURS,
                    current: hour,
                    label: "Hour",
                    disabled: hourDisabled,
                    // Keep the minute if still in the future, otherwise take the first free minute of that hour.
                    set: (h: string) => setTime(`${h}:${minute && !isPast(date, `${h}:${minute}`) ? minute : (MINUTES.find((m) => !isPast(date, `${h}:${m}`)) ?? "00")}`),
                  },
                  { ref: minuteRef, list: minutes, current: minute, label: "Minute", disabled: minuteDisabled, set: (m: string) => setTime(`${hour ?? "12"}:${m}`) },
                ].map((col) => (
                  <div key={col.label} ref={col.ref} role="group" aria-label={col.label} className="flex h-40 w-14 flex-col gap-0.5 overflow-y-auto rounded-lg bg-canvas p-1 sm:h-[252px]">
                    {col.list.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => col.set(v)}
                        disabled={v !== col.current && col.disabled(v)}
                        aria-pressed={v === col.current}
                        className={`${cell} shrink-0 disabled:cursor-not-allowed ${v === col.current ? "bg-brand font-semibold text-white" : "text-ink hover:bg-white disabled:text-muted/40 disabled:hover:bg-transparent"}`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => {
                setDate(null);
                setTime(null);
              }}
              className="h-9 rounded-lg px-3 text-[12.5px] font-semibold text-muted hover:bg-canvas hover:text-ink"
            >
              Clear
            </button>
            <div className="flex items-center gap-3">
              <span className="text-[11.5px] text-muted">
                {isPast(date, time) ? "Choose a future time" : date && !time ? "Choose a time" : !date && time ? "Choose a date" : null}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="h-9 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand-dark"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
