import { DEFAULT_LAT, DEFAULT_LNG, LS_COORDS_KEY, LS_METHOD_KEY } from '@/pages/tools/prayer/prayerHelpers';
import { isoDayIn, OFFSETS } from '../../../convex/lib/ramadan';

const LS_OFFSET_KEY = 'ramadan_startOffset';
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// Storage can be unavailable (private mode): fall back to defaults.
const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
};

export interface Place {
  latitude: number;
  longitude: number;
  timezone: string;
  method?: string;
  /** False when we show Mbour because the location is not known. */
  known: boolean;
}

/** The location and method already chosen on the Prayer Times page. */
export function savedPlace(): Place {
  const method = read(LS_METHOD_KEY) ?? undefined;
  try {
    const { lat, lng } = JSON.parse(read(LS_COORDS_KEY) ?? '') as { lat: unknown; lng: unknown };
    if (typeof lat === 'number' && typeof lng === 'number') {
      return { latitude: lat, longitude: lng, timezone: deviceTimezone(), method, known: true };
    }
  } catch { /* nothing saved yet */ }
  return { latitude: DEFAULT_LAT, longitude: DEFAULT_LNG, timezone: 'Africa/Dakar', method, known: false };
}

export const savePlace = (lat: number, lng: number) => write(LS_COORDS_KEY, JSON.stringify({ lat, lng }));
export const saveMethod = (method: string) => write(LS_METHOD_KEY, method);

export function savedOffset(): number {
  const offset = Number(read(LS_OFFSET_KEY) ?? 0);
  return OFFSETS.includes(offset) ? offset : 0;
}
export const saveOffset = (offset: number) => write(LS_OFFSET_KEY, String(offset));

export const today = (timezone = deviceTimezone(), now = Date.now()) => isoDayIn(now, timezone);
