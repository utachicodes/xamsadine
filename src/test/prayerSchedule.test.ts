import { describe, expect, it } from 'vitest';
import { aladhanMethodToAdhan, nextDailyRun, prayersBetween } from '../../convex/lib/prayerSchedule';
import { getRamadanRange } from '../../convex/periodTracker';

const HOUR = 60 * 60 * 1000;
const localTime = (at: number, timeZone: string) =>
  new Date(at).toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });

const PLACES = {
  Dakar: { latitude: 14.7167, longitude: -17.4677, timezone: 'Africa/Dakar' },
  Paris: { latitude: 48.8566, longitude: 2.3522, timezone: 'Europe/Paris' },
  'New York': { latitude: 40.7128, longitude: -74.006, timezone: 'America/New_York' },
  Jakarta: { latitude: -6.2088, longitude: 106.8456, timezone: 'Asia/Jakarta' },
  Auckland: { latitude: -36.8509, longitude: 174.7645, timezone: 'Pacific/Auckland' },
};

describe('prayer notification times', () => {
  it('sends Maghrib in Paris at sunset, not an hour early', () => {
    const run = Date.UTC(2027, 1, 10, 0, 10);
    const maghrib = prayersBetween(PLACES.Paris, run, nextDailyRun(run)).find((p) => p.key === 'maghrib')!;
    expect(localTime(maghrib.at, 'Europe/Paris')).toBe('18:03');
  });

  it.each(Object.entries(PLACES))('misses and repeats nothing in %s, at plausible local times', (_name, place) => {
    const start = Date.UTC(2027, 1, 8, 0, 10);
    const sent: { key: string; at: number }[] = [];
    let run = start;
    for (let day = 0; day < 30; day++) {
      for (const { key, at } of prayersBetween(place, run, nextDailyRun(run))) {
        sent.push({ key, at });
        const hour = Number(localTime(at, place.timezone).slice(0, 2));
        const [min, max] = { fajr: [3, 7], dhuhr: [11, 14], asr: [14, 18], maghrib: [17, 21], isha: [18, 22] }[key];
        expect(hour, `${key} ${localTime(at, place.timezone)}`).toBeGreaterThanOrEqual(min);
        expect(hour, `${key} ${localTime(at, place.timezone)}`).toBeLessThanOrEqual(max);
      }
      run = nextDailyRun(run);
    }
    expect(sent).toEqual(prayersBetween(place, start, run));
    expect(Math.abs(sent.length - 150)).toBeLessThanOrEqual(1);
    // The five prayers always follow each other in order.
    const order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    for (let i = 1; i < sent.length; i++) {
      expect(order.indexOf(sent[i].key)).toBe((order.indexOf(sent[i - 1].key) + 1) % 5);
    }
  });

  it('finds the next daily run', () => {
    const run = Date.UTC(2027, 1, 10, 0, 10);
    expect(nextDailyRun(run - 1)).toBe(run);
    expect(nextDailyRun(run)).toBe(run + 24 * HOUR);
  });

  it('uses the angles of the method chosen on the Prayer Times page', () => {
    const fajrAngle = (id?: number) => aladhanMethodToAdhan(id).fajrAngle;
    // The six methods offered there, then the default.
    expect([3, 2, 5, 1, 4, 12, undefined].map(fajrAngle)).toEqual([18, 15, 19.5, 18, 18.5, 12, 18]);
  });
});

describe('Ramadan days owed', () => {
  it('stops before Eid', () => {
    const { start, end } = getRamadanRange(2027)!;
    expect(new Date(start).toISOString().slice(0, 10)).toBe('2027-02-08');
    expect(new Date(end).toISOString().slice(0, 10)).toBe('2027-03-08');
  });
});
