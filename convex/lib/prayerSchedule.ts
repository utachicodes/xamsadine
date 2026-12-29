import { CalculationMethod, Coordinates, PrayerTimes, type CalculationParameters } from "adhan";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PrayerKey = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export const PRAYER_KEYS: PrayerKey[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];

/**
 * Aladhan's method ids (https://aladhan.com/calculation-methods), which the
 * Prayer Times page stores, so that chat, notifications and that page agree.
 */
export function aladhanMethodToAdhan(method?: number): CalculationParameters {
  switch (method) {
    case 1: return CalculationMethod.Karachi();
    case 2: return CalculationMethod.NorthAmerica();
    case 4: return CalculationMethod.UmmAlQura();
    case 5: return CalculationMethod.Egyptian();
    case 7: return CalculationMethod.Tehran();
    case 9: return CalculationMethod.Kuwait();
    case 10: return CalculationMethod.Qatar();
    case 11: return CalculationMethod.Singapore();
    case 12: { // Union des Organisations Islamiques de France: 12 degrees for both
      const france = CalculationMethod.Other();
      france.fajrAngle = 12;
      france.ishaAngle = 12;
      return france;
    }
    case 13: return CalculationMethod.Turkey();
    case 15: return CalculationMethod.MoonsightingCommittee();
    case 16: return CalculationMethod.Dubai();
    case 3:
    default:
      return CalculationMethod.MuslimWorldLeague();
  }
}

/** Notification settings store a name (older rows) or an Aladhan id. */
export function methodFromSetting(method?: string): CalculationParameters {
  switch (method) {
    case "ISNA": return aladhanMethodToAdhan(2);
    case "Egypt": return aladhanMethodToAdhan(5);
    case "Karachi": return aladhanMethodToAdhan(1);
    case "UmmAlQura": return aladhanMethodToAdhan(4);
    default: return aladhanMethodToAdhan(method && /^\d+$/.test(method) ? Number(method) : undefined);
  }
}

/** The calendar day at `at` in `timezone`, as a Date adhan can read. */
export function localCalendarDay(at: number, timezone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(get("year"), get("month") - 1, get("day"));
}

/**
 * Every prayer with from < time <= until. adhan already returns real instants:
 * the time zone only decides which calendar days to look at, and must never be
 * added to or taken from the result.
 */
export function prayersBetween(
  place: { latitude: number; longitude: number; timezone: string; method?: string },
  from: number,
  until: number,
): { key: PrayerKey; at: number }[] {
  const coordinates = new Coordinates(place.latitude, place.longitude);
  const parameters = methodFromSetting(place.method);
  const found = [];
  // One day either side: a prayer can fall past midnight at high latitudes.
  for (let t = from - DAY_MS; t <= until + DAY_MS; t += DAY_MS) {
    const times = new PrayerTimes(coordinates, localCalendarDay(t, place.timezone), parameters);
    for (const key of PRAYER_KEYS) {
      const at = times[key].getTime();
      if (at > from && at <= until) found.push({ key, at });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Start (Fajr) and end (Maghrib) of the fast on a calendar day, YYYY-MM-DD. */
export function fastingTimes(
  place: { latitude: number; longitude: number; method?: string },
  isoDay: string,
): { fajr: number; maghrib: number } {
  const [year, month, day] = isoDay.split("-").map(Number);
  const times = new PrayerTimes(
    new Coordinates(place.latitude, place.longitude),
    new Date(year, month - 1, day),
    methodFromSetting(place.method),
  );
  return { fajr: times.fajr.getTime(), maghrib: times.maghrib.getTime() };
}

/** When the daily scheduling job runs next (00:10 UTC, see crons.ts). */
export function nextDailyRun(now: number): number {
  const today = Math.floor(now / DAY_MS) * DAY_MS + 10 * 60 * 1000;
  return today > now ? today : today + DAY_MS;
}
