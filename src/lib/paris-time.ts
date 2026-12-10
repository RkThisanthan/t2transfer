// Journey times are Paris wall-clock strings, so "now" must be Paris time too (server runs in UTC).

/** Current Paris wall-clock time as "YYYY-MM-DD HH:mm". */
export function parisNow(at: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** "2026-12-05T22:30" / "2026-12-05 22:30:00" → "2026-12-05 22:30" (comparable as text). */
export const minuteKey = (v: string) => v.replace("T", " ").slice(0, 16);
