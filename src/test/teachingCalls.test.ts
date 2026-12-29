// @vitest-environment edge-runtime
// Calls and consultations on the real functions, with a fake media server.
import { decodeProtectedHeader, jwtVerify } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { child, code, DAY, self, setup, type World } from './teachingWorld';

const MINUTE = 60_000;
const SECRET = 'test-secret-test-secret-test-secret';

type Sent = { method: string; body: Record<string, unknown> };
let w: World;
let sent: Sent[];
let inRoom: { identity: string; tracks?: object[] }[];
let mediaServerStatus: number;

const at = (ms: number) => vi.setSystemTime(ms);
const methods = () => sent.map((s) => s.method);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubEnv('LIVEKIT_URL', 'wss://media.example.test/');
  vi.stubEnv('LIVEKIT_API_KEY', 'test-key');
  vi.stubEnv('LIVEKIT_API_SECRET', SECRET);
  sent = [];
  inRoom = [];
  mediaServerStatus = 200;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const method = url.split('/').pop()!;
    expect(url).toBe(`https://media.example.test/twirp/livekit.RoomService/${method}`);
    await jwtVerify(String((init.headers as Record<string, string>).Authorization).slice(7), new TextEncoder().encode(SECRET));
    sent.push({ method, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(method === 'ListParticipants' ? { participants: inRoom } : {}), { status: mediaServerStatus });
  });
  w = await setup();
  await w.approve(w.teacher);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const claims = async (token: string) => {
  expect(decodeProtectedHeader(token).alg).toBe('HS256');
  return (await jwtVerify(token, new TextEncoder().encode(SECRET))).payload as {
    sub: string; iss: string; name: string; exp: number; attributes: object;
    video: { room: string; canPublishSources: string[]; [grant: string]: unknown };
  };
};
const enforce = (sessionId: Id<'liveSessions'>) => w.t.action(internal.teaching.calls.enforce, { sessionId });

/** A free class with one confirmed learner, and the time its session starts. */
async function freeClass(overrides = {}) {
  const { courseId, sessionId } = await w.publishCourse({ priceXof: 0, ...overrides });
  const enrolmentId = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
  const startsAt = (await w.t.run((ctx) => ctx.db.get(sessionId)))!.startsAt;
  return { courseId, sessionId, enrolmentId, startsAt };
}
const join = (who: { as: World['learner']['as'] }, sessionId: Id<'liveSessions'>, enrolmentId?: Id<'enrolments'>) =>
  who.as.action(api.teaching.calls.join, { sessionId, enrolmentId });

describe('entering a call', () => {
  it('gives the teacher a room, then lets the confirmed learner in with fewer rights', async () => {
    const { sessionId, enrolmentId, startsAt } = await freeClass();
    at(startsAt);
    const host = await join(w.teacher, sessionId);
    const learner = await join(w.learner, sessionId);
    const hostClaims = await claims(host.token);
    const learnerClaims = await claims(learner.token);

    expect(methods()).toEqual(['CreateRoom']);
    expect(sent[0].body).toMatchObject({ name: hostClaims.video.room, max_participants: 11 });
    expect(hostClaims.video.room).toMatch(/^[0-9a-f]{32}$/);
    expect(learnerClaims.video.room).toBe(hostClaims.video.room);
    expect(learner.mediaKey).toBe(host.mediaKey);
    expect(host.mediaKey).toMatch(/^[0-9a-f]{64}$/);

    expect(hostClaims).toMatchObject({ iss: 'test-key', sub: 'host', name: 'Oustaz Test', attributes: { role: 'host' } });
    expect(hostClaims.video.canPublishSources).toContain('screen_share');
    expect(learnerClaims).toMatchObject({ sub: enrolmentId, name: 'learner', attributes: { role: 'learner' } });
    expect(learnerClaims.video).toMatchObject({ canPublishSources: ['microphone'], canPublishData: false, canUpdateOwnMetadata: false });
    for (const c of [hostClaims, learnerClaims]) {
      expect(c.video.roomAdmin).toBeUndefined();
      expect(c.video.roomCreate).toBeUndefined();
      expect(c.exp - Date.now() / 1000).toBeLessThanOrEqual(121);
    }
    // Neither the room name nor the key can be read any other way.
    const readable = JSON.stringify([
      await w.learner.as.query(api.teaching.calls.lobby, { sessionId }),
      await w.teacher.as.query(api.teaching.scholars.dashboard, {}),
      await w.admin.as.query(api.teaching.admin.overview, {}),
    ]);
    expect(readable).not.toContain(host.mediaKey);
    expect(readable).not.toContain(hostClaims.video.room);
  });

  it('refuses everyone without a confirmed place', async () => {
    const { sessionId, startsAt, courseId } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    for (const who of [w.stranger, w.admin, w.moderator, w.otherTeacher]) {
      await expect(join(who, sessionId)).rejects.toMatchObject(code('forbidden'));
      expect(await who.as.query(api.teaching.calls.lobby, { sessionId })).toBeNull();
    }
    await expect(w.t.action(api.teaching.calls.join, { sessionId })).rejects.toMatchObject(code('sign_in_required'));
    expect(await w.t.query(api.teaching.calls.lobby, { sessionId })).toBeNull();
    // Someone else's place cannot be borrowed.
    const other = await freeClass();
    await expect(join(w.stranger, sessionId, other.enrolmentId)).rejects.toMatchObject(code('forbidden'));
    expect(courseId).not.toBe(other.courseId);
  });

  it('does not admit a learner who has only declared a payment', async () => {
    await w.openPayments();
    const { courseId, sessionId } = await w.publishCourse();
    const { paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    const startsAt = (await w.t.run((ctx) => ctx.db.get(sessionId)))!.startsAt;
    const early = Date.now();
    at(startsAt);
    await join(w.teacher, sessionId);
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('forbidden'));
    at(early);
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });
    at(startsAt);
    await join(w.learner, sessionId);
  });

  it('opens only around the session, and never before the teacher', async () => {
    const { sessionId, startsAt } = await freeClass();
    at(startsAt - 31 * MINUTE);
    await expect(join(w.teacher, sessionId)).rejects.toMatchObject(code('call_not_open'));
    at(startsAt - 20 * MINUTE);
    await join(w.teacher, sessionId);
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('call_not_open'));
    at(startsAt + 91 * MINUTE);
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('call_not_open'));
    await expect(join(w.teacher, sessionId)).rejects.toMatchObject(code('call_not_open'));

    const next = await freeClass();
    at(next.startsAt);
    await expect(join(w.learner, next.sessionId)).rejects.toMatchObject(code('call_waiting_for_teacher'));
    expect((await w.learner.as.query(api.teaching.calls.lobby, { sessionId: next.sessionId }))!.started).toBe(false);
  });

  it('gives a guardian one separate place per child', async () => {
    const { courseId, sessionId, startsAt } = await freeClass({ openToChildren: true });
    const awa = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: child });
    at(startsAt);
    await join(w.teacher, sessionId);
    expect(await claims((await join(w.learner, sessionId, awa)).token)).toMatchObject({ sub: awa, name: 'Awa' });
  });

  it('stays closed, with a clear reason, when the media server is missing or down', async () => {
    const { sessionId, startsAt } = await freeClass();
    at(startsAt);
    mediaServerStatus = 500;
    await expect(join(w.teacher, sessionId)).rejects.toMatchObject(code('calls_unavailable'));
    // Learners are not let into a room that was never created.
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('call_waiting_for_teacher'));
    vi.stubEnv('LIVEKIT_API_SECRET', '');
    await expect(join(w.teacher, sessionId)).rejects.toMatchObject(code('calls_not_configured'));
    expect((await w.admin.as.query(api.teaching.admin.overview, {})).callsConfigured).toBe(false);
  });
});

describe('ending access during a call', () => {
  it('disconnects a removed learner and refuses them for the rest of the session', async () => {
    const { sessionId, enrolmentId, startsAt } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    await join(w.learner, sessionId);
    await expect(
      w.learner.as.mutation(api.teaching.calls.remove, { sessionId, enrolmentId }),
    ).rejects.toMatchObject(code('forbidden'));
    await w.teacher.as.mutation(api.teaching.calls.remove, { sessionId, enrolmentId });
    inRoom = [{ identity: 'host' }, { identity: enrolmentId }];
    sent = [];
    await enforce(sessionId);
    const removed = sent.filter((s) => s.method === 'RemoveParticipant').map((s) => s.body.identity);
    expect(new Set(removed)).toEqual(new Set([enrolmentId]));
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('call_removed'));
  });

  it('closes the room when the teacher ends it, and only the teacher can', async () => {
    const { sessionId, startsAt } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    await expect(w.learner.as.mutation(api.teaching.calls.end, { sessionId })).rejects.toMatchObject(code('forbidden'));
    await w.teacher.as.mutation(api.teaching.calls.end, { sessionId });
    await enforce(sessionId);
    expect(methods()).toContain('DeleteRoom');
    await expect(join(w.learner, sessionId)).rejects.toMatchObject(code('call_ended'));
    // Ended by accident: the teacher can reopen.
    await join(w.teacher, sessionId);
    await join(w.learner, sessionId);
  });

  it('closes a running call on suspension and removes a learner who cancels', async () => {
    const { sessionId, enrolmentId, startsAt } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    await join(w.learner, sessionId);
    inRoom = [{ identity: 'host' }, { identity: enrolmentId }];
    await enforce(sessionId);
    expect(methods()).not.toContain('RemoveParticipant');

    await w.learner.as.mutation(api.teaching.enrolments.cancel, { enrolmentId });
    await enforce(sessionId);
    expect(methods()).toContain('RemoveParticipant');

    const upcomingSweeps = async () =>
      (await w.t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect())).filter(
        (j) => j.name.includes('enforce') && j.scheduledTime > Date.now(),
      ).length;
    const before = await upcomingSweeps();
    const scholarId = (await w.teacher.as.query(api.teaching.scholars.me, {}))!._id;
    await w.admin.as.mutation(api.teaching.admin.setScholarSuspended, { scholarId, suspended: true, note: 'Signalement' });
    // The suspension itself schedules the disconnection.
    expect(await upcomingSweeps()).toBeGreaterThan(before);
    await enforce(sessionId);
    expect(methods()).toContain('DeleteRoom');
    await expect(join(w.teacher, sessionId)).rejects.toMatchObject(code('course_unavailable'));
  });

  it('closes the room once the time is over', async () => {
    const { sessionId, startsAt } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    at(startsAt + 91 * MINUTE);
    await enforce(sessionId);
    expect(methods()).toContain('DeleteRoom');
  });

  it('lets the teacher, and nobody else, mute a microphone', async () => {
    const { sessionId, enrolmentId, startsAt } = await freeClass();
    at(startsAt);
    await join(w.teacher, sessionId);
    inRoom = [{ identity: enrolmentId, tracks: [{ sid: 'TR_1', source: 'MICROPHONE', muted: false }, { sid: 'TR_2', source: 'CAMERA' }] }];
    await expect(w.learner.as.action(api.teaching.calls.mute, { sessionId, enrolmentId })).rejects.toMatchObject(code('forbidden'));
    await w.teacher.as.action(api.teaching.calls.mute, { sessionId, enrolmentId });
    expect(sent.filter((s) => s.method === 'MutePublishedTrack').map((s) => s.body)).toEqual([
      { room: expect.any(String), identity: enrolmentId, track_sid: 'TR_1', muted: true },
    ]);
  });
});

describe('consultations', () => {
  const slots = { count: 2, durationMinutes: 30, priceXof: 0, language: 'wolof' as const };
  const open = (overrides = {}) =>
    w.teacher.as.mutation(api.teaching.consultations.open, { startsAt: Date.now() + 2 * DAY, ...slots, ...overrides });
  const available = () => w.t.query(api.teaching.consultations.available, {});
  const book = (who: World['learner'], courseId: Id<'courses'>, note?: string) =>
    who.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self, note });
  const sessionOf = async (courseId: Id<'courses'>) =>
    (await w.t.run((ctx) => ctx.db.query('liveSessions').withIndex('courseId_startsAt', (q) => q.eq('courseId', courseId)).unique()))!;

  it('books one person per slot, shows the note only to the scholar, and runs the call with both cameras', async () => {
    await open();
    const [first, second] = await available();
    expect(second.startsAt - first.startsAt).toBe(30 * MINUTE);
    await book(w.learner, first.courseId, 'Question sur un héritage');
    expect((await available()).map((s) => s.courseId)).toEqual([second.courseId]);
    await expect(book(w.stranger, first.courseId)).rejects.toMatchObject(code('course_full'));
    expect(await w.stranger.as.query(api.teaching.courses.catalog, {})).toEqual([]);

    const dashboard = await w.teacher.as.query(api.teaching.scholars.dashboard, {});
    expect(JSON.stringify(dashboard)).toContain('héritage');
    const elsewhere = [
      await w.stranger.as.query(api.teaching.courses.view, { courseId: first.courseId }),
      await w.admin.as.query(api.teaching.admin.overview, {}),
      await available(),
    ];
    expect(JSON.stringify(elsewhere)).not.toContain('héritage');

    const session = await sessionOf(first.courseId);
    at(session.startsAt);
    await join(w.teacher, session._id);
    expect((await claims((await join(w.learner, session._id)).token)).video.canPublishSources).toEqual(['microphone', 'camera']);
    expect(sent[0].body).toMatchObject({ max_participants: 2 });
    await expect(join(w.stranger, session._id)).rejects.toMatchObject(code('forbidden'));
  });

  it('never double-books the scholar, across consultations and classes', async () => {
    const startsAt = Date.now() + 2 * DAY;
    await open({ startsAt });
    await expect(open({ startsAt: startsAt + 59 * MINUTE })).rejects.toMatchObject(code('slot_overlap'));
    await expect(open({ startsAt: startsAt - 45 * MINUTE })).rejects.toMatchObject(code('slot_overlap'));
    await open({ startsAt: startsAt + 60 * MINUTE });
    const { courseId } = await w.publishCourse();
    await expect(
      w.teacher.as.mutation(api.teaching.courses.addSession, { courseId, title: 'Séance', startsAt: startsAt + 10 * MINUTE, durationMinutes: 60 }),
    ).rejects.toMatchObject(code('slot_overlap'));
  });

  it('closes paid booking 12 hours ahead and frees an unpaid slot after two', async () => {
    await w.openPayments();
    await expect(open({ priceXof: 3000, startsAt: Date.now() + 11 * 60 * MINUTE })).rejects.toMatchObject(code('invalid_input'));
    await open({ priceXof: 3000, count: 1 });
    const [slot] = await available();
    await book(w.learner, slot.courseId);
    expect(await available()).toEqual([]);
    at(Date.now() + 121 * MINUTE);
    expect(await available()).toHaveLength(1);
    at(slot.startsAt - 11 * 60 * MINUTE);
    expect(await available()).toEqual([]);
    await expect(book(w.stranger, slot.courseId)).rejects.toMatchObject(code('course_unavailable'));
  });

  it('cannot settle a payment once the time has passed, only refund it', async () => {
    await w.openPayments();
    await open({ priceXof: 3000, count: 1 });
    const [slot] = await available();
    const { paymentId } = await w.enrolAndDeclare(w.learner, slot.courseId, 'REF-0001');
    at(slot.startsAt + 1);
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 3000 }),
    ).rejects.toMatchObject(code('course_unavailable'));
    await w.admin.as.mutation(api.teaching.admin.refundPayment, { paymentId, refundReference: 'BACK-1', note: 'Trop tard' });
  });

  it('lets the scholar withdraw a slot: free bookings end, paid ones wait for a refund', async () => {
    await w.openPayments();
    await open({ priceXof: 3000, count: 1 });
    await open({ startsAt: Date.now() + 3 * DAY, count: 1 });
    const [paid, free] = await available();
    const { paymentId, enrolmentId } = await w.enrolAndDeclare(w.learner, paid.courseId, 'REF-0001');
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 3000 });
    const freeBooking = await book(w.learner, free.courseId);

    const cancel = async (who: World['learner'], courseId: Id<'courses'>) =>
      who.as.mutation(api.teaching.consultations.cancel, { sessionId: (await sessionOf(courseId))._id });
    await expect(cancel(w.learner, paid.courseId)).rejects.toMatchObject(code('not_approved_scholar'));
    await cancel(w.teacher, paid.courseId);
    await cancel(w.teacher, free.courseId);

    const status = (id: Id<'enrolments'>) => w.t.run(async (ctx) => (await ctx.db.get(id))!.status);
    expect(await status(freeBooking)).toBe('cancelled');
    expect(await status(enrolmentId)).toBe('confirmed');
    const { payments } = await w.admin.as.query(api.teaching.admin.overview, {});
    expect(payments).toMatchObject([{ _id: paymentId, refundDue: true }]);
    expect(await available()).toEqual([]);
  });

  it('is for adults, and course functions cannot be used on a slot', async () => {
    await open({ count: 1 });
    const [slot] = await available();
    await expect(
      w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId: slot.courseId, learner: child }),
    ).rejects.toMatchObject(code('child_not_allowed'));
    await expect(
      w.teacher.as.mutation(api.teaching.courses.archive, { courseId: slot.courseId }),
    ).rejects.toMatchObject(code('not_found'));
  });
});

describe('reminders', () => {
  it('reach the learner and the teacher, unless the session moved or was cancelled', async () => {
    const { sessionId, startsAt } = await freeClass();
    await w.t.run(async (ctx) => {
      for (const { userId } of [w.learner, w.teacher, w.stranger]) {
        await ctx.db.insert('pushSubscriptions', { userId, endpoint: `https://push.test/${userId}`, p256dh: 'k', auth: 'a' });
      }
    });
    const pushes = async () =>
      (await w.t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect()))
        .filter((j) => j.name.includes('sendPush'))
        .map((j) => (j.args[0] as { endpoint: string }).endpoint);
    await w.t.mutation(internal.teaching.notify.remind, { sessionId, startsAt: startsAt + 1 });
    expect(await pushes()).toEqual([]);
    await w.t.mutation(internal.teaching.notify.remind, { sessionId, startsAt });
    expect((await pushes()).sort()).toEqual([w.learner, w.teacher].map((u) => `https://push.test/${u.userId}`).sort());
  });
});
