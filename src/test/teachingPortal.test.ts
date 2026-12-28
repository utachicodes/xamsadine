// @vitest-environment edge-runtime
// Runs the real Convex functions against an in-memory backend.
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.{ts,js}');

const DAY = 24 * 60 * 60 * 1000;
const LINK = 'https://meet.google.com/abc-defg-hij';

const application = {
  displayName: 'Oustaz Test',
  bio: 'Enseignant du Coran depuis plusieurs années.',
  qualifications: 'Études dans un daara, ijaza de récitation.',
  references: 'Imam de la mosquée du quartier',
  subjects: ['quran' as const],
  languages: ['french' as const],
  city: 'Dakar',
  phone: '+221 77 000 00 00',
  isAdult: true,
};

const courseInput = {
  title: 'Tajwid pour débutants',
  description: 'Apprendre les règles de base de la récitation.',
  subject: 'tajwid' as const,
  language: 'french' as const,
  priceXof: 5000,
  capacity: 10,
  openToChildren: false,
};

const self = { kind: 'self' as const, isAdult: true };
const child = { kind: 'child' as const, firstName: 'Awa', birthYear: new Date().getUTCFullYear() - 10, guardianConsent: true };

async function setup() {
  const t = convexTest(schema, modules);
  registerRateLimiter(t);

  const account = async (name: string, role: 'user' | 'moderator' | 'admin' = 'user') => {
    const userId = await t.run((ctx) =>
      ctx.db.insert('users', { name, fullName: `${name} Diop`, email: `${name}@example.test`, role }),
    );
    return { userId, as: t.withIdentity({ subject: `${userId}|test-session` }) };
  };

  const admin = await account('admin', 'admin');
  const moderator = await account('moderator', 'moderator');
  const teacher = await account('teacher');
  const otherTeacher = await account('other');
  const learner = await account('learner');
  const stranger = await account('stranger');

  const approve = async (who: typeof teacher) => {
    const scholarId = await who.as.mutation(api.teaching.scholars.saveProfile, application);
    const scholar = await who.as.query(api.teaching.scholars.me, {});
    await admin.as.mutation(api.teaching.admin.reviewScholar, {
      scholarId,
      decision: 'approved',
      note: 'Vérifié auprès de la référence.',
      seenUpdatedAt: scholar!.updatedAt,
    });
    return scholarId;
  };

  const openPayments = (platformFeeBps = 0) =>
    admin.as.mutation(api.teaching.admin.saveSettings, {
      platformFeeBps,
      collectionAccounts: [{ operator: 'wave', number: '+221770000001', accountName: 'Compte de test' }],
    });

  const publishCourse = async (overrides: Partial<typeof courseInput> = {}) => {
    const courseId = await teacher.as.mutation(api.teaching.courses.create, { ...courseInput, ...overrides });
    const sessionId = await teacher.as.mutation(api.teaching.courses.addSession, {
      courseId,
      title: 'Séance 1',
      startsAt: Date.now() + DAY,
      durationMinutes: 60,
      meetingUrl: LINK,
    });
    await teacher.as.mutation(api.teaching.courses.publish, { courseId });
    return { courseId, sessionId };
  };

  const paymentOf = async (enrolmentId: Id<'enrolments'>) =>
    (await t.run((ctx) =>
      ctx.db
        .query('coursePayments')
        .withIndex('enrolmentId', (q) => q.eq('enrolmentId', enrolmentId))
        .unique(),
    ))!;

  const enrolAndDeclare = async (who: typeof learner, courseId: Id<'courses'>, reference: string) => {
    const enrolmentId = await who.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    await who.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'wave', reference });
    return { enrolmentId, paymentId: (await paymentOf(enrolmentId))._id };
  };

  const linksSeenBy = async (who: { as: typeof admin.as }, courseId: string) => {
    const view = await who.as.query(api.teaching.courses.view, { courseId });
    return view?.sessions.map((s) => s.meetingUrl).filter(Boolean) ?? [];
  };

  return {
    t, account, admin, moderator, teacher, otherTeacher, learner, stranger,
    approve, openPayments, publishCourse, paymentOf, enrolAndDeclare, linksSeenBy,
  };
}

type World = Awaited<ReturnType<typeof setup>>;

const code = (value: string) => ({ data: { code: value } });

let w: World;
beforeEach(async () => {
  vi.useRealTimers();
  w = await setup();
});

describe('every teaching mutation is behind sign-in', () => {
  it('rejects an anonymous caller on each exported mutation, with none forgotten', async () => {
    await w.approve(w.teacher);
    await w.openPayments();
    const { courseId, sessionId } = await w.publishCourse();
    const { enrolmentId, paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    const scholarId = (await w.teacher.as.query(api.teaching.scholars.me, {}))!._id;
    const reportId = await w.t.run((ctx) =>
      ctx.db.insert('teachingReports', {
        reporterUserId: w.learner.userId,
        targetType: 'course',
        targetId: courseId,
        reason: 'other',
        details: 'details',
        status: 'open',
        createdAt: Date.now(),
      }),
    );
    const session = { title: 'Séance', startsAt: Date.now() + DAY, durationMinutes: 60, meetingUrl: LINK };
    const note = 'une note';

    const calls = {
      'scholars.saveProfile': [api.teaching.scholars.saveProfile, application],
      'courses.create': [api.teaching.courses.create, courseInput],
      'courses.update': [api.teaching.courses.update, { courseId, ...courseInput }],
      'courses.publish': [api.teaching.courses.publish, { courseId }],
      'courses.archive': [api.teaching.courses.archive, { courseId }],
      'courses.addSession': [api.teaching.courses.addSession, { courseId, ...session }],
      'courses.updateSession': [api.teaching.courses.updateSession, { sessionId, ...session }],
      'courses.cancelSession': [api.teaching.courses.cancelSession, { sessionId }],
      'enrolments.enrol': [api.teaching.enrolments.enrol, { courseId, learner: self }],
      'enrolments.submitPayment': [api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'wave', reference: 'REF-9' }],
      'enrolments.cancel': [api.teaching.enrolments.cancel, { enrolmentId }],
      'reports.file': [api.teaching.reports.file, { targetType: 'course', targetId: courseId, reason: 'other', details: 'details' }],
      'admin.reviewScholar': [api.teaching.admin.reviewScholar, { scholarId, decision: 'approved', note, seenUpdatedAt: 0 }],
      'admin.setScholarSuspended': [api.teaching.admin.setScholarSuspended, { scholarId, suspended: true, note }],
      'admin.setCourseSuspended': [api.teaching.admin.setCourseSuspended, { courseId, suspended: true, note }],
      'admin.confirmPayment': [api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 }],
      'admin.rejectPayment': [api.teaching.admin.rejectPayment, { paymentId, note }],
      'admin.refundPayment': [api.teaching.admin.refundPayment, { paymentId, refundReference: 'BACK-1', note }],
      'admin.recordPayout': [api.teaching.admin.recordPayout, { scholarId, amountXof: 1, operator: 'wave', reference: 'OUT-1' }],
      'admin.saveSettings': [api.teaching.admin.saveSettings, { platformFeeBps: 0, collectionAccounts: [] }],
      'admin.closeReport': [api.teaching.admin.closeReport, { reportId, status: 'resolved', resolution: note }],
    } as const;

    // Discover the mutations from the source, so a new one cannot skip this test.
    const exported: string[] = [];
    for (const [path, load] of Object.entries(import.meta.glob('../../convex/teaching/**/*.ts'))) {
      const file = path.replace('../../convex/teaching/', '').replace('.ts', '');
      for (const [name, value] of Object.entries((await load()) as Record<string, unknown>)) {
        if ((value as { isMutation?: boolean } | null)?.isMutation) exported.push(`${file}.${name}`);
      }
    }
    expect(Object.keys(calls).sort()).toEqual(exported.sort());

    // The table mixes argument shapes, so the calls are made untyped.
    type Untyped = { mutation: (fn: unknown, args: unknown) => Promise<unknown> };
    const anonymous = w.t as unknown as Untyped;
    for (const [name, [fn, args]] of Object.entries(calls)) {
      await expect(anonymous.mutation(fn, args), name).rejects.toMatchObject(code('sign_in_required'));
    }

    // Admin functions also refuse signed-in users, including moderators and the scholar.
    for (const [name, [fn, args]] of Object.entries(calls)) {
      if (!name.startsWith('admin.')) continue;
      for (const who of [w.stranger, w.moderator, w.teacher, w.learner]) {
        await expect((who.as as unknown as Untyped).mutation(fn, args), name).rejects.toMatchObject(code('forbidden'));
      }
    }
    await expect(w.learner.as.query(api.teaching.admin.overview, {})).rejects.toMatchObject(code('forbidden'));
    await expect(w.t.query(api.teaching.admin.overview, {})).rejects.toMatchObject(code('sign_in_required'));
  });

  it('keeps course management to the approved scholar who owns the course', async () => {
    await w.approve(w.teacher);
    await w.approve(w.otherTeacher);
    const { courseId, sessionId } = await w.publishCourse();
    const session = { title: 'Séance', startsAt: Date.now() + DAY, durationMinutes: 60, meetingUrl: LINK };
    const attempts = (as: World['teacher']['as']) => [
      () => as.mutation(api.teaching.courses.update, { courseId, ...courseInput, priceXof: 1 }),
      () => as.mutation(api.teaching.courses.publish, { courseId }),
      () => as.mutation(api.teaching.courses.archive, { courseId }),
      () => as.mutation(api.teaching.courses.addSession, { courseId, ...session }),
      () => as.mutation(api.teaching.courses.updateSession, { sessionId, ...session }),
      () => as.mutation(api.teaching.courses.cancelSession, { sessionId }),
    ];
    for (const attempt of attempts(w.otherTeacher.as)) {
      await expect(attempt()).rejects.toMatchObject(code('forbidden'));
    }
    for (const attempt of attempts(w.stranger.as)) {
      await expect(attempt()).rejects.toMatchObject(code('not_approved_scholar'));
    }
  });
});

describe('vetting', () => {
  it('lets only approved scholars create courses, through pending, rejected and suspended', async () => {
    const create = () => w.teacher.as.mutation(api.teaching.courses.create, courseInput);
    await expect(create()).rejects.toMatchObject(code('not_approved_scholar'));

    const scholarId = await w.teacher.as.mutation(api.teaching.scholars.saveProfile, application);
    await expect(create()).rejects.toMatchObject(code('not_approved_scholar'));
    expect(await w.t.query(api.teaching.scholars.profile, { scholarId })).toBeNull();

    const seen = async () => (await w.teacher.as.query(api.teaching.scholars.me, {}))!.updatedAt;
    await w.admin.as.mutation(api.teaching.admin.reviewScholar, {
      scholarId, decision: 'rejected', note: 'Références injoignables', seenUpdatedAt: await seen(),
    });
    await expect(create()).rejects.toMatchObject(code('not_approved_scholar'));

    await w.teacher.as.mutation(api.teaching.scholars.saveProfile, application);
    expect((await w.teacher.as.query(api.teaching.scholars.me, {}))!.status).toBe('pending');
    await w.admin.as.mutation(api.teaching.admin.reviewScholar, {
      scholarId, decision: 'approved', note: 'Références vérifiées', seenUpdatedAt: await seen(),
    });
    await create();

    await w.admin.as.mutation(api.teaching.admin.setScholarSuspended, { scholarId, suspended: true, note: 'Signalement' });
    await expect(create()).rejects.toMatchObject(code('not_approved_scholar'));
    await expect(w.teacher.as.mutation(api.teaching.scholars.saveProfile, application)).rejects.toMatchObject(code('forbidden'));
  });

  it('refuses self-approval, stale applications and identity changes after approval', async () => {
    const own = await w.admin.as.mutation(api.teaching.scholars.saveProfile, application);
    const mine = await w.admin.as.query(api.teaching.scholars.me, {});
    await expect(
      w.admin.as.mutation(api.teaching.admin.reviewScholar, {
        scholarId: own, decision: 'approved', note: 'moi-même', seenUpdatedAt: mine!.updatedAt,
      }),
    ).rejects.toMatchObject(code('self_review'));

    const scholarId = await w.teacher.as.mutation(api.teaching.scholars.saveProfile, application);
    await expect(
      w.admin.as.mutation(api.teaching.admin.reviewScholar, {
        scholarId, decision: 'approved', note: 'ancienne version', seenUpdatedAt: 1,
      }),
    ).rejects.toMatchObject(code('invalid_state'));

    await w.approve(w.otherTeacher);
    await expect(
      w.otherTeacher.as.mutation(api.teaching.scholars.saveProfile, { ...application, displayName: 'Un nom célèbre' }),
    ).rejects.toMatchObject(code('invalid_state'));
  });

  it('requires an adult applicant', async () => {
    await expect(
      w.teacher.as.mutation(api.teaching.scholars.saveProfile, { ...application, isAdult: false }),
    ).rejects.toMatchObject(code('adult_required'));
  });

  it('never exposes a scholar phone number or references publicly', async () => {
    const scholarId = await w.approve(w.teacher);
    const { courseId } = await w.publishCourse();
    const publicData = JSON.stringify([
      await w.t.query(api.teaching.scholars.profile, { scholarId }),
      await w.t.query(api.teaching.courses.view, { courseId }),
      await w.t.query(api.teaching.courses.catalog, {}),
    ]);
    expect(publicData).not.toContain('221770000000');
    expect(publicData).not.toContain('Imam de la mosquée');
    expect(publicData).not.toContain('Vérifié auprès');
    expect(publicData).not.toContain(LINK);
  });
});

describe('payment and meeting links', () => {
  let courseId: Id<'courses'>;
  let scholarId: Id<'scholars'>;
  beforeEach(async () => {
    scholarId = await w.approve(w.teacher);
    await w.openPayments();
    courseId = (await w.publishCourse()).courseId;
  });

  it('shows the link only after an admin confirms, and only to that learner', async () => {
    const enrolmentId = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);

    await w.learner.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'wave', reference: 'REF-0001' });
    // Declaring a payment does not pay.
    expect((await w.paymentOf(enrolmentId)).status).toBe('submitted');
    expect((await w.learner.as.query(api.teaching.enrolments.mine, {}))[0].status).toBe('awaiting_payment');
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);

    const paymentId = (await w.paymentOf(enrolmentId))._id;
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 500 }),
    ).rejects.toMatchObject(code('amount_mismatch'));
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });

    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([LINK]);
    expect(await w.linksSeenBy(w.stranger, courseId)).toEqual([]);
    expect(await w.linksSeenBy({ as: w.t as never }, courseId)).toEqual([]);
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 }),
    ).rejects.toMatchObject(code('invalid_state'));

    const audit = await w.t.run((ctx) => ctx.db.query('teachingAudit').collect());
    expect(audit.filter((a) => a.targetId === paymentId).map((a) => [a.action, a.actorUserId])).toEqual([
      ['payment.submitted', w.learner.userId],
      ['payment.confirmed', w.admin.userId],
    ]);
  });

  it('cannot be completed by the client', async () => {
    const enrolmentId = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    const forged = { enrolmentId, operator: 'wave' as const, reference: 'REF-0001', status: 'confirmed' };
    await expect(w.learner.as.mutation(api.teaching.enrolments.submitPayment, forged as never)).rejects.toThrow();
    await expect(
      w.stranger.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'wave', reference: 'REF-2' }),
    ).rejects.toMatchObject(code('forbidden'));
    await expect(w.stranger.as.mutation(api.teaching.enrolments.cancel, { enrolmentId })).rejects.toMatchObject(code('forbidden'));
    // An operator the platform has no account with is refused.
    await expect(
      w.learner.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'orange_money', reference: 'REF-3' }),
    ).rejects.toMatchObject(code('invalid_input'));
  });

  it('stops an admin confirming their own purchase or their own course', async () => {
    const own = await w.enrolAndDeclare(w.admin, courseId, 'REF-ADMIN');
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId: own.paymentId, receivedAmountXof: 5000 }),
    ).rejects.toMatchObject(code('self_review'));

    const theirs = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    await w.t.run((ctx) => ctx.db.patch(w.teacher.userId, { role: 'admin' }));
    await expect(
      w.teacher.as.mutation(api.teaching.admin.confirmPayment, { paymentId: theirs.paymentId, receivedAmountXof: 5000 }),
    ).rejects.toMatchObject(code('self_review'));
  });

  it('never settles the same mobile money receipt twice', async () => {
    const first = await w.enrolAndDeclare(w.learner, courseId, 'MP-1234');
    const second = await w.enrolAndDeclare(w.stranger, courseId, 'mp1234');
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId: first.paymentId, receivedAmountXof: 5000 });
    const queue = await w.admin.as.query(api.teaching.admin.overview, {});
    expect(queue.payments.find((p) => p._id === second.paymentId)?.duplicateReference).toBe(true);
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId: second.paymentId, receivedAmountXof: 5000 }),
    ).rejects.toMatchObject(code('duplicate_reference'));
  });

  it('lets a rejected payment be declared again', async () => {
    const { enrolmentId, paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'WRONG-1');
    await w.admin.as.mutation(api.teaching.admin.rejectPayment, { paymentId, note: 'Introuvable' });
    const view = await w.learner.as.query(api.teaching.courses.view, { courseId });
    expect(view!.myEnrolments[0].payment).toMatchObject({ status: 'rejected', note: 'Introuvable' });
    await w.learner.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId, operator: 'wave', reference: 'RIGHT-1' });
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });
  });

  it('closes the link on refund, course suspension and scholar suspension', async () => {
    const { enrolmentId, paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });
    // Paid seats cannot be cancelled from the client.
    await expect(w.learner.as.mutation(api.teaching.enrolments.cancel, { enrolmentId })).rejects.toMatchObject(code('invalid_state'));

    await w.admin.as.mutation(api.teaching.admin.setCourseSuspended, { courseId, suspended: true, note: 'Signalement' });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);
    await expect(w.teacher.as.mutation(api.teaching.courses.publish, { courseId })).rejects.toMatchObject(code('course_unavailable'));
    await w.admin.as.mutation(api.teaching.admin.setCourseSuspended, { courseId, suspended: false, note: 'Levée' });
    await w.teacher.as.mutation(api.teaching.courses.publish, { courseId });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([LINK]);

    await w.admin.as.mutation(api.teaching.admin.setScholarSuspended, { scholarId, suspended: true, note: 'Signalement' });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);
    expect(await w.t.query(api.teaching.courses.catalog, {})).toEqual([]);
    expect(await w.stranger.as.query(api.teaching.courses.view, { courseId })).toBeNull();
    await expect(
      w.stranger.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self }),
    ).rejects.toMatchObject(code('course_unavailable'));
    await w.admin.as.mutation(api.teaching.admin.setScholarSuspended, { scholarId, suspended: false, note: 'Levée' });

    await w.admin.as.mutation(api.teaching.admin.refundPayment, { paymentId, refundReference: 'BACK-1', note: 'Demande du parent' });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);
    const dashboard = await w.teacher.as.query(api.teaching.scholars.dashboard, {});
    expect(dashboard!.totals).toMatchObject({ grossXof: 0, netXof: 0, balanceXof: 0 });
    expect(dashboard!.ledger[0].status).toBe('refunded');
  });

  it('keeps confirmed access on an archived course but takes no new money', async () => {
    const paid = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId: paid.paymentId, receivedAmountXof: 5000 });
    const pending = await w.enrolAndDeclare(w.stranger, courseId, 'REF-0002');
    await w.teacher.as.mutation(api.teaching.courses.archive, { courseId });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([LINK]);
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId: pending.paymentId, receivedAmountXof: 5000 }),
    ).rejects.toMatchObject(code('course_unavailable'));
    await w.admin.as.mutation(api.teaching.admin.refundPayment, {
      paymentId: pending.paymentId, refundReference: 'BACK-2', note: 'Cours fermé',
    });
  });

  it('hides the link of a cancelled session', async () => {
    const { paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });
    const view = await w.learner.as.query(api.teaching.courses.view, { courseId });
    await w.teacher.as.mutation(api.teaching.courses.cancelSession, { sessionId: view!.sessions[0]._id });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);
  });
});

describe('fees and earnings', () => {
  it('defaults to no platform fee and fixes the fee at enrolment time', async () => {
    const scholarId = await w.approve(w.teacher);
    expect((await w.admin.as.query(api.teaching.admin.overview, {})).settings.platformFeeBps).toBe(0);
    await w.openPayments(1000);
    const { courseId } = await w.publishCourse();
    const { paymentId } = await w.enrolAndDeclare(w.learner, courseId, 'REF-0001');
    await w.openPayments(2000);
    await w.teacher.as.mutation(api.teaching.courses.update, { courseId, ...courseInput, priceXof: 9000 });
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, { paymentId, receivedAmountXof: 5000 });

    const dashboard = await w.teacher.as.query(api.teaching.scholars.dashboard, {});
    expect(dashboard!.platformFeeBps).toBe(2000);
    expect(dashboard!.ledger[0]).toMatchObject({ priceXof: 5000, feeBps: 1000, platformFeeXof: 500, scholarNetXof: 4500 });
    expect(dashboard!.courses[0].learners).toEqual([{ enrolmentId: expect.any(String), firstName: 'learner', childAge: null }]);
    expect(JSON.stringify(dashboard!.courses)).not.toContain('@example.test');

    const payout = (amountXof: number, reference: string) =>
      w.admin.as.mutation(api.teaching.admin.recordPayout, { scholarId, amountXof, operator: 'wave', reference });
    await expect(payout(4501, 'OUT-1')).rejects.toMatchObject(code('exceeds_balance'));
    await expect(payout(-100, 'OUT-1')).rejects.toMatchObject(code('invalid_input'));
    await payout(4000, 'OUT-1');
    await expect(payout(100, 'OUT-1')).rejects.toMatchObject(code('duplicate_reference'));
    await expect(payout(501, 'OUT-2')).rejects.toMatchObject(code('exceeds_balance'));
    expect((await w.teacher.as.query(api.teaching.scholars.dashboard, {}))!.totals).toMatchObject({
      grossXof: 5000, platformFeeXof: 500, netXof: 4500, paidOutXof: 4000, balanceXof: 500,
    });
    expect(await w.learner.as.query(api.teaching.scholars.dashboard, {})).toBeNull();
  });

  it('validates the fee, price and capacity', async () => {
    await w.approve(w.teacher);
    for (const platformFeeBps of [-1, 3001, 10.5]) {
      await expect(
        w.admin.as.mutation(api.teaching.admin.saveSettings, { platformFeeBps, collectionAccounts: [] }),
      ).rejects.toMatchObject(code('invalid_input'));
    }
    for (const bad of [{ priceXof: -1 }, { priceXof: 10.5 }, { priceXof: 10_000_000 }, { capacity: 0 }]) {
      await expect(
        w.teacher.as.mutation(api.teaching.courses.create, { ...courseInput, ...bad }),
      ).rejects.toMatchObject(code('invalid_input'));
    }
  });

  it('refuses paid enrolment until there is an account to pay into', async () => {
    await w.approve(w.teacher);
    const { courseId } = await w.publishCourse();
    await expect(
      w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self }),
    ).rejects.toMatchObject(code('payments_not_open'));
  });

  it('confirms a free course at once, with no payment record', async () => {
    await w.approve(w.teacher);
    const { courseId } = await w.publishCourse({ priceXof: 0 });
    const enrolmentId = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([LINK]);
    expect(await w.t.run((ctx) => ctx.db.query('coursePayments').collect())).toEqual([]);
    await w.learner.as.mutation(api.teaching.enrolments.cancel, { enrolmentId });
    expect(await w.linksSeenBy(w.learner, courseId)).toEqual([]);
  });
});

describe('seats', () => {
  it('holds an unpaid seat for 48 hours, then releases it without overbooking', async () => {
    await w.approve(w.teacher);
    await w.openPayments();
    const { courseId } = await w.publishCourse({ capacity: 1 });
    // A later session keeps the course on sale after the clock jumps.
    await w.teacher.as.mutation(api.teaching.courses.addSession, {
      courseId, title: 'Séance 2', startsAt: Date.now() + 10 * DAY, durationMinutes: 60, meetingUrl: LINK,
    });
    const slow = await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    const enrol = () => w.stranger.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    await expect(enrol()).rejects.toMatchObject(code('course_full'));

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 3 * DAY);
    const fast = await enrol();
    await w.stranger.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId: fast, operator: 'wave', reference: 'FAST-1' });
    await w.admin.as.mutation(api.teaching.admin.confirmPayment, {
      paymentId: (await w.paymentOf(fast))._id, receivedAmountXof: 5000,
    });
    // The late payer may still declare money they sent, but it cannot be confirmed.
    await w.learner.as.mutation(api.teaching.enrolments.submitPayment, { enrolmentId: slow, operator: 'wave', reference: 'SLOW-1' });
    await expect(
      w.admin.as.mutation(api.teaching.admin.confirmPayment, {
        paymentId: (await w.paymentOf(slow))._id, receivedAmountXof: 5000,
      }),
    ).rejects.toMatchObject(code('course_full'));
  });

  it('refuses duplicates and enrolling in your own course', async () => {
    await w.approve(w.teacher);
    await w.openPayments();
    const { courseId } = await w.publishCourse();
    await w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self });
    await expect(
      w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self }),
    ).rejects.toMatchObject(code('already_enrolled'));
    await expect(
      w.teacher.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self }),
    ).rejects.toMatchObject(code('own_course'));
  });

  it('stops selling a course once no session is left', async () => {
    await w.approve(w.teacher);
    const { courseId } = await w.publishCourse({ priceXof: 0 });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 3 * DAY);
    expect(await w.t.query(api.teaching.courses.catalog, {})).toEqual([]);
    expect((await w.t.query(api.teaching.courses.view, { courseId }))!.available).toBe(false);
    await expect(
      w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner: self }),
    ).rejects.toMatchObject(code('course_unavailable'));
  });

  it('will not publish without a future session or accept one in the past', async () => {
    await w.approve(w.teacher);
    const courseId = await w.teacher.as.mutation(api.teaching.courses.create, courseInput);
    await expect(w.teacher.as.mutation(api.teaching.courses.publish, { courseId })).rejects.toMatchObject(code('no_upcoming_session'));
    const session = { courseId, title: 'Séance', durationMinutes: 60 };
    await expect(
      w.teacher.as.mutation(api.teaching.courses.addSession, { ...session, startsAt: Date.now() - 1000, meetingUrl: LINK }),
    ).rejects.toMatchObject(code('invalid_input'));
    await expect(
      w.teacher.as.mutation(api.teaching.courses.addSession, { ...session, startsAt: Date.now() + DAY, meetingUrl: 'https://wa.me/221770000000' }),
    ).rejects.toMatchObject(code('invalid_meeting_url'));
  });
});

describe('safety', () => {
  it('admits children only through a consenting guardian on a course open to them', async () => {
    await w.approve(w.teacher);
    const closed = (await w.publishCourse({ priceXof: 0 })).courseId;
    const open = (await w.publishCourse({ priceXof: 0, openToChildren: true })).courseId;
    const enrol = (courseId: Id<'courses'>, learner: typeof child | typeof self) =>
      w.learner.as.mutation(api.teaching.enrolments.enrol, { courseId, learner });

    await expect(enrol(open, { ...self, isAdult: false })).rejects.toMatchObject(code('adult_required'));
    await expect(enrol(closed, child)).rejects.toMatchObject(code('child_not_allowed'));
    await expect(enrol(open, { ...child, guardianConsent: false })).rejects.toMatchObject(code('guardian_consent_required'));
    await expect(enrol(open, { ...child, birthYear: 1990 })).rejects.toMatchObject(code('invalid_input'));
    await enrol(open, child);
    await expect(enrol(open, child)).rejects.toMatchObject(code('already_enrolled'));
    await enrol(open, { ...child, firstName: 'Moussa' });

    const dashboard = await w.teacher.as.query(api.teaching.scholars.dashboard, {});
    const learners = dashboard!.courses.find((c) => c._id === open)!.learners;
    expect(learners.map((l) => [l.firstName, l.childAge])).toEqual([['Awa', 10], ['Moussa', 10]]);
  });

  it('collects reports for admins, once per person while open', async () => {
    await w.approve(w.teacher);
    const { courseId } = await w.publishCourse();
    const report = { targetType: 'course' as const, targetId: courseId, reason: 'child_safety' as const, details: 'Un problème sérieux' };
    await w.learner.as.mutation(api.teaching.reports.file, report);
    await expect(w.learner.as.mutation(api.teaching.reports.file, report)).rejects.toMatchObject(code('already_reported'));
    await expect(
      w.learner.as.mutation(api.teaching.reports.file, { ...report, targetId: w.learner.userId }),
    ).rejects.toMatchObject(code('not_found'));

    const { reports } = await w.admin.as.query(api.teaching.admin.overview, {});
    expect(reports).toMatchObject([{ targetName: courseInput.title, reason: 'child_safety' }]);
    await w.admin.as.mutation(api.teaching.admin.closeReport, { reportId: reports[0]._id, status: 'resolved', resolution: 'Cours suspendu' });
    expect((await w.admin.as.query(api.teaching.admin.overview, {})).reports).toEqual([]);
  });
});
