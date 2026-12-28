import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type MutationCtx } from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import {
  audit,
  getSettings,
  nextSessionOf,
  publicScholar,
  requireOwnCourse,
  requireApprovedScholar,
  seatsTaken,
  sessionsOf,
  viewer,
} from "./access";
import { fail } from "./errors";
import {
  cleanMeetingUrl,
  cleanText,
  isWholeNumberBetween,
  MAX_CAPACITY,
  MAX_COURSES_PER_SCHOLAR,
  MAX_PRICE_XOF,
  MAX_SESSIONS_PER_COURSE,
  SUBJECTS,
  TEACHING_LANGUAGES,
} from "./model";

const courseArgs = {
  title: v.string(),
  description: v.string(),
  subject: v.union(...SUBJECTS.map((s) => v.literal(s))),
  language: v.union(...TEACHING_LANGUAGES.map((l) => v.literal(l))),
  priceXof: v.number(),
  capacity: v.number(),
  openToChildren: v.boolean(),
};

const sessionArgs = {
  title: v.string(),
  startsAt: v.number(),
  durationMinutes: v.number(),
  meetingUrl: v.string(),
};

function cleanCourse(args: {
  title: string;
  description: string;
  priceXof: number;
  capacity: number;
}) {
  if (!isWholeNumberBetween(args.priceXof, 0, MAX_PRICE_XOF)) fail("invalid_input", "priceXof");
  if (!isWholeNumberBetween(args.capacity, 1, MAX_CAPACITY)) fail("invalid_input", "capacity");
  return {
    title: cleanText(args.title, 3, 120) ?? fail("invalid_input", "title"),
    description: cleanText(args.description, 20, 3000) ?? fail("invalid_input", "description"),
  };
}

function cleanSession(args: { title: string; startsAt: number; durationMinutes: number; meetingUrl: string }) {
  if (!Number.isFinite(args.startsAt) || args.startsAt <= Date.now()) fail("invalid_input", "startsAt");
  if (!isWholeNumberBetween(args.durationMinutes, 15, 240)) fail("invalid_input", "durationMinutes");
  return {
    title: cleanText(args.title, 2, 120) ?? fail("invalid_input", "sessionTitle"),
    startsAt: args.startsAt,
    durationMinutes: args.durationMinutes,
    meetingUrl: cleanMeetingUrl(args.meetingUrl) ?? fail("invalid_meeting_url"),
  };
}

async function limitWrites(ctx: MutationCtx, userId: Id<"users">) {
  await rateLimiter.limit(ctx, "teachingCourseWrite", { key: userId, throws: true });
}

/** A suspended course is frozen until an admin reinstates it. */
async function requireEditableCourse(ctx: MutationCtx, courseId: Id<"courses">) {
  const owned = await requireOwnCourse(ctx, courseId);
  if (owned.course.status === "suspended") fail("course_unavailable");
  await limitWrites(ctx, owned.user._id);
  return owned;
}

export const create = mutation({
  args: courseArgs,
  handler: async (ctx, args) => {
    const { user, scholar } = await requireApprovedScholar(ctx);
    await limitWrites(ctx, user._id);
    const text = cleanCourse(args);
    const existing = await ctx.db
      .query("courses")
      .withIndex("scholarId", (q) => q.eq("scholarId", scholar._id))
      .collect();
    if (existing.length >= MAX_COURSES_PER_SCHOLAR) fail("limit_reached");
    const now = Date.now();
    const id = await ctx.db.insert("courses", {
      ...args,
      ...text,
      scholarId: scholar._id,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, user._id, "course.created", "course", id, `${args.priceXof} XOF`);
    return id;
  },
});

export const update = mutation({
  args: { courseId: v.id("courses"), ...courseArgs },
  handler: async (ctx, { courseId, ...args }) => {
    const { user } = await requireEditableCourse(ctx, courseId);
    await ctx.db.patch(courseId, { ...args, ...cleanCourse(args), updatedAt: Date.now() });
    await audit(ctx, user._id, "course.updated", "course", courseId, `${args.priceXof} XOF`);
  },
});

export const publish = mutation({
  args: { courseId: v.id("courses") },
  handler: async (ctx, { courseId }) => {
    const { user } = await requireEditableCourse(ctx, courseId);
    const now = Date.now();
    if (!(await nextSessionOf(ctx, courseId, now))) fail("no_upcoming_session");
    await ctx.db.patch(courseId, { status: "published", updatedAt: now });
    await audit(ctx, user._id, "course.published", "course", courseId);
  },
});

/** Closes new enrolments. Confirmed learners keep their access. */
export const archive = mutation({
  args: { courseId: v.id("courses") },
  handler: async (ctx, { courseId }) => {
    const { user } = await requireEditableCourse(ctx, courseId);
    await ctx.db.patch(courseId, { status: "archived", updatedAt: Date.now() });
    await audit(ctx, user._id, "course.archived", "course", courseId);
  },
});

export const addSession = mutation({
  args: { courseId: v.id("courses"), ...sessionArgs },
  handler: async (ctx, { courseId, ...args }) => {
    await requireEditableCourse(ctx, courseId);
    const session = cleanSession(args);
    if ((await sessionsOf(ctx, courseId)).length >= MAX_SESSIONS_PER_COURSE) fail("limit_reached");
    return await ctx.db.insert("liveSessions", { ...session, courseId, cancelled: false });
  },
});

export const updateSession = mutation({
  args: { sessionId: v.id("liveSessions"), ...sessionArgs },
  handler: async (ctx, { sessionId, ...args }) => {
    const session = await ctx.db.get(sessionId);
    if (!session) fail("not_found");
    await requireEditableCourse(ctx, session.courseId);
    await ctx.db.patch(sessionId, cleanSession(args));
  },
});

export const cancelSession = mutation({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get(sessionId);
    if (!session) fail("not_found");
    await requireEditableCourse(ctx, session.courseId);
    await ctx.db.patch(sessionId, { cancelled: true });
  },
});

/** Public catalogue. Small payload on purpose: many learners are on slow data. */
export const catalog = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const courses = await ctx.db
      .query("courses")
      .withIndex("status", (q) => q.eq("status", "published"))
      .order("desc")
      .take(100);

    const scholars = new Map<Id<"scholars">, Doc<"scholars"> | null>();
    const out = [];
    for (const course of courses) {
      if (!scholars.has(course.scholarId)) scholars.set(course.scholarId, await ctx.db.get(course.scholarId));
      const scholar = scholars.get(course.scholarId);
      if (!scholar || scholar.status !== "approved") continue;
      const next = await nextSessionOf(ctx, course._id, now);
      if (!next) continue;
      out.push({
        _id: course._id,
        title: course.title,
        subject: course.subject,
        language: course.language,
        priceXof: course.priceXof,
        openToChildren: course.openToChildren,
        scholarName: scholar.displayName,
        nextSessionAt: next.startsAt,
      });
    }
    return out;
  },
});

/**
 * One course as the caller may see it. Meeting links are attached to sessions
 * only for a signed-in account with a confirmed enrolment, while the course and
 * its scholar are in good standing.
 */
export const view = query({
  args: { courseId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("courses", args.courseId);
    const course = id ? await ctx.db.get(id) : null;
    if (!course) return null;
    const scholar = await ctx.db.get(course.scholarId);
    if (!scholar) return null;

    const user = await viewer(ctx);
    const mine = user
      ? await ctx.db
          .query("enrolments")
          .withIndex("userId_courseId", (q) => q.eq("userId", user._id).eq("courseId", course._id))
          .collect()
      : [];
    const isOwner = !!user && scholar.userId === user._id;
    const listed = course.status === "published" && scholar.status === "approved";
    const enrolled = mine.some((e) => e.status !== "cancelled");
    if (!listed && !isOwner && !enrolled) return null;

    const linksOpen =
      mine.some((e) => e.status === "confirmed") &&
      scholar.status === "approved" &&
      (course.status === "published" || course.status === "archived");

    const sessions = (await sessionsOf(ctx, course._id)).map((s) => ({
      _id: s._id,
      title: s.title,
      startsAt: s.startsAt,
      durationMinutes: s.durationMinutes,
      cancelled: s.cancelled,
      meetingUrl: linksOpen && !s.cancelled ? s.meetingUrl : null,
    }));

    const myEnrolments = [];
    for (const e of mine) {
      if (e.status === "cancelled") continue;
      const payment = await ctx.db
        .query("coursePayments")
        .withIndex("enrolmentId", (q) => q.eq("enrolmentId", e._id))
        .unique();
      myEnrolments.push({
        _id: e._id,
        status: e.status,
        learnerKind: e.learnerKind,
        childFirstName: e.childFirstName ?? null,
        priceXof: e.priceXof,
        payment: payment
          ? {
              status: payment.status,
              operator: payment.operator ?? null,
              reference: payment.reference ?? null,
              note: payment.status === "rejected" || payment.status === "refunded" ? (payment.decisionNote ?? null) : null,
            }
          : null,
      });
    }

    const { platformFeeBps, collectionAccounts } = await getSettings(ctx);
    const awaitingMoney = myEnrolments.some((e) => e.status === "awaiting_payment");

    return {
      _id: course._id,
      title: course.title,
      description: course.description,
      subject: course.subject,
      language: course.language,
      priceXof: course.priceXof,
      openToChildren: course.openToChildren,
      status: course.status,
      available: listed && !!(await nextSessionOf(ctx, course._id, Date.now())),
      isOwner,
      seatsLeft: Math.max(0, course.capacity - (await seatsTaken(ctx, course._id, Date.now()))),
      platformFeeBps,
      paymentsOpen: collectionAccounts.length > 0,
      // The number to pay is shown only to someone who has a seat to pay for.
      collectionAccounts: awaitingMoney && listed ? collectionAccounts : [],
      scholar: publicScholar(scholar),
      sessions,
      myEnrolments,
    };
  },
});
