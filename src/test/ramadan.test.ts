// @vitest-environment edge-runtime
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import { suhoorToSend } from '../../convex/notifications';
import { nextDailyRun } from '../../convex/lib/prayerSchedule';
import { addDays, ramadanFor } from '../../convex/lib/ramadan';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.{ts,js}');

describe('ramadanFor', () => {
  it('counts down, runs for the month, then points to the next one', () => {
    expect(ramadanFor('2026-12-29')).toMatchObject({ hijriYear: 1448, phase: 'before', daysUntil: 41, day: null });
    expect(ramadanFor('2027-02-07')).toMatchObject({ phase: 'before', daysUntil: 1 });
    expect(ramadanFor('2027-02-08')).toMatchObject({ phase: 'during', day: 1, eid: '2027-03-09' });
    // The 30th day stays open: it is Eid only if the moon was seen.
    expect(ramadanFor('2027-03-09')).toMatchObject({ hijriYear: 1448, day: 30 });
    expect(ramadanFor('2027-03-10')).toMatchObject({ hijriYear: 1449, phase: 'before' });
  });

  it('follows a later local first day', () => {
    expect(ramadanFor('2027-02-08', 1)).toMatchObject({ daysUntil: 1, start: '2027-02-09', eid: '2027-03-10' });
  });

  it('matches the Umm al-Qura calendar', () => {
    const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    let from = '2019-01-01';
    for (let i = 0; i < 16; i++) {
      const { start, eid } = ramadanFor(from)!;
      expect([start, eid].map((d) => hijri.format(new Date(d)).replace(/ .*/, ''))).toEqual(['9/1', '10/1']);
      from = addDays(start, 31);
    }
  });
});

describe('suhoor reminder', () => {
  const paris = { suhoorEnabled: true, suhoorMinutes: 45, latitude: 48.8566, longitude: 2.3522, timezone: 'Europe/Paris' };
  const month = (settings: Parameters<typeof suhoorToSend>[0], offset = 0) => {
    const sent = [];
    for (let run = Date.UTC(2027, 1, 1, 0, 10); run < Date.UTC(2027, 2, 20); run = nextDailyRun(run)) {
      sent.push(...suhoorToSend(settings, offset, run, nextDailyRun(run)));
    }
    return sent;
  };

  it.each([
    ['Paris', paris],
    ['New York', { ...paris, latitude: 40.7128, longitude: -74.006, timezone: 'America/New_York' }],
    ['Jakarta', { ...paris, latitude: -6.2088, longitude: 106.8456, timezone: 'Asia/Jakarta' }],
  ])('wakes people in %s once before each Fajr of the month, and on no other day', (_name, settings) => {
    const sent = month(settings);
    expect(sent.map((s) => s.day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    const date = new Date(sent[0].at).toLocaleDateString('en-CA', { timeZone: settings.timezone });
    expect(date).toBe('2027-02-08');
  });

  it('shifts with the local first day and stays off unless asked for', () => {
    expect(month(paris, 1)[0].at - month(paris)[0].at).toBeGreaterThan(23 * 3_600_000);
    expect(month({ ...paris, suhoorEnabled: undefined })).toEqual([]);
  });
});

describe('ramadan progress', () => {
  let t: ReturnType<typeof convexTest>;
  const account = async (name: string) => {
    const userId = await t.run((ctx) => ctx.db.insert('users', { name, email: `${name}@example.test`, role: 'user' }));
    return { userId, as: t.withIdentity({ subject: `${userId}|session` }) };
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2027, 1, 12, 12) });
    t = convexTest(schema, modules);
    registerRateLimiter(t);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps each day in one state and keeps people apart', async () => {
    const awa = await account('awa');
    const ali = await account('ali');
    await awa.as.mutation(api.ramadan.setDay, { hijriYear: 1448, day: 2, status: 'fasted' });
    await awa.as.mutation(api.ramadan.setDay, { hijriYear: 1448, day: 1, status: 'fasted' });
    await awa.as.mutation(api.ramadan.setDay, { hijriYear: 1448, day: 2, status: 'missed' });
    await awa.as.mutation(api.ramadan.setJuz, { hijriYear: 1448, juz: 3, read: true });
    await awa.as.mutation(api.ramadan.setStartOffset, { hijriYear: 1448, startOffset: 1 });

    expect(await awa.as.query(api.ramadan.mine, { hijriYear: 1448 })).toEqual({ fasted: [1], missed: [2], juz: [3], startOffset: 1 });
    expect(await ali.as.query(api.ramadan.mine, { hijriYear: 1448 })).toBeNull();
    expect(await t.query(api.ramadan.mine, { hijriYear: 1448 })).toBeNull();
    expect(await t.query(internal.ramadan._startOffset, { userId: awa.userId })).toBe(1);
  });

  it('refuses visitors and values that make no sense', async () => {
    const { as } = await account('awa');
    await expect(t.mutation(api.ramadan.setDay, { hijriYear: 1448, day: 1, status: 'fasted' })).rejects.toThrow();
    for (const day of [0, 31, 1.5]) {
      await expect(as.mutation(api.ramadan.setDay, { hijriYear: 1448, day, status: 'fasted' })).rejects.toThrow();
    }
    await expect(as.mutation(api.ramadan.setDay, { hijriYear: 1500, day: 1, status: 'fasted' })).rejects.toThrow();
    await expect(as.mutation(api.ramadan.setStartOffset, { hijriYear: 1448, startOffset: 9 })).rejects.toThrow();
  });

  it('saves everything the notification settings page sends', async () => {
    const { as } = await account('awa');
    await as.mutation(api.notifications.saveSettings, { suhoorEnabled: true, suhoorMinutes: 60, quietHoursEnabled: true, language: 'fr' });
    expect(await as.query(api.notifications.getMySettings, {})).toMatchObject({ suhoorMinutes: 60, language: 'fr' });
    await expect(as.mutation(api.notifications.saveSettings, { suhoorMinutes: 5 })).rejects.toThrow();
  });
});
