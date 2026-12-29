import { Coordinates, PrayerTimes } from "adhan";
import { aladhanMethodToAdhan, localCalendarDay } from "./lib/prayerSchedule";

// Inline prayer times for chat (#81). The client only sends coordinates the
// user already granted on the Prayer Times page (persisted there); without
// them the chat keeps the previous "open the Prayer Times page" reply.

export interface InlinePrayerTime {
  name: string;
  /** "HH:MM" in the requested timezone. */
  time: string;
}

export function computePrayerTimesForChat(input: {
  lat: number;
  lng: number;
  method?: number;
  timezone?: string;
  date?: Date;
}): InlinePrayerTime[] {
  const timezone = input.timezone && input.timezone.length > 0 ? input.timezone : "UTC";
  const now = input.date ?? new Date();

  const localDate = localCalendarDay(now.getTime(), timezone);

  const coords = new Coordinates(input.lat, input.lng);
  const pt = new PrayerTimes(coords, localDate, aladhanMethodToAdhan(input.method));

  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const at = (d: Date) => fmt.format(d);

  return [
    { name: "Fajr", time: at(pt.fajr) },
    { name: "Sunrise", time: at(pt.sunrise) },
    { name: "Dhuhr", time: at(pt.dhuhr) },
    { name: "Asr", time: at(pt.asr) },
    { name: "Maghrib", time: at(pt.maghrib) },
    { name: "Isha", time: at(pt.isha) },
  ];
}
