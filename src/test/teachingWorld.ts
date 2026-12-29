// A small teaching portal on an in-memory backend, shared by the portal suites.
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.{ts,js}');

export const DAY = 24 * 60 * 60 * 1000;

export const application = {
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

export const courseInput = {
  title: 'Tajwid pour débutants',
  description: 'Apprendre les règles de base de la récitation.',
  subject: 'tajwid' as const,
  language: 'french' as const,
  priceXof: 5000,
  capacity: 10,
  openToChildren: false,
};

export const self = { kind: 'self' as const, isAdult: true };
export const child = { kind: 'child' as const, firstName: 'Awa', birthYear: new Date().getUTCFullYear() - 10, guardianConsent: true };

export async function setup() {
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

  let published = 0;
  const publishCourse = async (overrides: Partial<typeof courseInput> = {}) => {
    const courseId = await teacher.as.mutation(api.teaching.courses.create, { ...courseInput, ...overrides });
    const sessionId = await teacher.as.mutation(api.teaching.courses.addSession, {
      courseId,
      title: 'Séance 1',
      // Two hours apart: a teacher cannot hold two sessions at once.
      startsAt: Date.now() + DAY + 2 * published++ * 60 * 60 * 1000,
      durationMinutes: 60,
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

  /** How many sessions this caller may join the call of. */
  const callsOpenTo = async (who: { as: typeof admin.as }, courseId: string) => {
    const view = await who.as.query(api.teaching.courses.view, { courseId });
    return view?.sessions.filter((s) => s.canJoin).length ?? 0;
  };

  return {
    t, account, admin, moderator, teacher, otherTeacher, learner, stranger,
    approve, openPayments, publishCourse, paymentOf, enrolAndDeclare, callsOpenTo,
  };
}

export type World = Awaited<ReturnType<typeof setup>>;

export const code = (value: string) => ({ data: { code: value } });
