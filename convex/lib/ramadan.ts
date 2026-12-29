// Ramadan dates, shared by the app and the backend. Pure: no Convex, no DOM.

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * First day and length from the Umm al-Qura calendar. Many countries follow
 * their own moon sighting, so people can shift the first day (see OFFSETS).
 */
const RAMADANS = [
  { hijriYear: 1440, start: "2019-05-06", days: 29 },
  { hijriYear: 1441, start: "2020-04-24", days: 30 },
  { hijriYear: 1442, start: "2021-04-13", days: 30 },
  { hijriYear: 1443, start: "2022-04-02", days: 30 },
  { hijriYear: 1444, start: "2023-03-23", days: 29 },
  { hijriYear: 1445, start: "2024-03-11", days: 30 },
  { hijriYear: 1446, start: "2025-03-01", days: 29 },
  { hijriYear: 1447, start: "2026-02-18", days: 30 },
  { hijriYear: 1448, start: "2027-02-08", days: 29 },
  { hijriYear: 1449, start: "2028-01-28", days: 29 },
  { hijriYear: 1450, start: "2029-01-16", days: 29 },
  { hijriYear: 1451, start: "2030-01-05", days: 30 },
  { hijriYear: 1452, start: "2030-12-26", days: 29 },
  { hijriYear: 1453, start: "2031-12-16", days: 29 },
  { hijriYear: 1454, start: "2032-12-04", days: 30 },
  { hijriYear: 1455, start: "2033-11-23", days: 30 },
];

/** Days the local first day may differ from Umm al-Qura. */
export const OFFSETS = [-1, 0, 1, 2];

/** A lunar month has 29 or 30 days; the last one depends on the moon. */
export const MAX_DAYS = 30;

const toUtc = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);
export const addDays = (isoDay: string, days: number) =>
  new Date(toUtc(isoDay) + days * DAY_MS).toISOString().slice(0, 10);

export interface Ramadan {
  hijriYear: number;
  /** First day of fasting, as YYYY-MM-DD. */
  start: string;
  /** Expected number of days (29 or 30). */
  days: number;
  /** Expected day of Eid al-Fitr. */
  eid: string;
  phase: "before" | "during";
  /** Whole days until the first day; 0 or less during Ramadan. */
  daysUntil: number;
  /** 1 to 30 during Ramadan, otherwise null. */
  day: number | null;
}

/** The current Ramadan or the next one, for a local calendar day. */
export function ramadanFor(today: string, offset = 0): Ramadan | null {
  for (const { hijriYear, start: expected, days } of RAMADANS) {
    const start = addDays(expected, offset);
    const index = Math.round((toUtc(today) - toUtc(start)) / DAY_MS);
    if (index >= MAX_DAYS) continue;
    const during = index >= 0;
    return {
      hijriYear, start, days, eid: addDays(start, days),
      phase: during ? "during" : "before",
      daysUntil: -index,
      day: during ? index + 1 : null,
    };
  }
  return null;
}

/** First and last expected fasting day of the Ramadan that starts in a Gregorian year. */
export function getRamadanRange(year: number): { start: number; end: number } | null {
  const entry = RAMADANS.find((r) => r.start.startsWith(`${year}-`));
  if (!entry) return null;
  const start = toUtc(entry.start);
  return { start, end: start + (entry.days - 1) * DAY_MS };
}

/** The calendar day at an instant in a time zone, as YYYY-MM-DD. */
export function isoDayIn(at: number, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
