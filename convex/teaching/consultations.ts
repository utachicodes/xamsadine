// One-to-one consultations. A scholar opens time slots; each slot is a private
// one-place course, booked through enrolments.enrol like any other.
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type QueryCtx } from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import { audit, enrolmentsOfCourse, requireApprovedScholar, seatsTaken } from "./access";
import { recheckCalls } from "./calls";
import { fail } from "./errors";
import {
  bookableUntil,
  isWholeNumberBetween,
  MAX_OPEN_SLOTS,
  MAX_PRICE_XOF,
  MAX_SESSION_MINUTES,
  MAX_SLOTS_AT_ONCE,
  TEACHING_LANGUAGES,
} from "./model";
import { notify, scheduleReminder } from "./notify";

const MINUTE = 60_000;

/** Classes and consultations share one calendar: a teacher cannot be in two calls. */
export async function hasOverlap(
  ctx: QueryCtx,
  scholarId: Id<"scholars">,
  startsAt: number,
  durationMinutes: number,
  except?: Id<"liveSessions">,
) {
  const end = startsAt + durationMinutes * MINUTE;
  const near = await ctx.db
    .query("liveSessions")
    .withIndex("scholarId_startsAt", (q) =>
      q.eq("scholarId", scholarId).gt("startsAt", startsAt - MAX_SESSION_MINUTES * MINUTE).lt("startsAt", end),
    )
    .collect();
  return near.some((s) => s._id !== except && !s.cancelled && s.startsAt + s.durationMinutes * MINUTE > startsAt);
}

/** Opens one or more back-to-back slots. */
export const open = mutation({
  args: {
    startsAt: v.number(),
    count: v.number(),
    durationMinutes: v.number(),
    priceXof: v.number(),
    language: v.union(...TEACHING_LANGUAGES.map((l) => v.literal(l))),
  },
  handler: async (ctx, args) => {
    const { user, scholar } = await requireApprovedScholar(ctx);
    await rateLimiter.limit(ctx, "teachingCourseWrite", { key: user._id, throws: true });
    const now = Date.now();
    if (!isWholeNumberBetween(args.count, 1, MAX_SLOTS_AT_ONCE)) fail("invalid_input", "count");
    if (!isWholeNumberBetween(args.durationMinutes, 15, 120)) fail("invalid_input", "durationMinutes");
    if (!isWholeNumberBetween(args.priceXof, 0, MAX_PRICE_XOF)) fail("invalid_input", "priceXof");
    if (!Number.isFinite(args.startsAt) || bookableUntil("consultation", args.priceXof, args.startsAt) <= now) {
      fail("invalid_input", "startsAt");
    }
    if (await hasOverlap(ctx, scholar._id, args.startsAt, args.durationMinutes * args.count)) fail("slot_overlap");

    const upcoming = await ctx.db
      .query("liveSessions")
      .withIndex("scholarId_startsAt", (q) => q.eq("scholarId", scholar._id).gt("startsAt", now))
      .collect();
    const open = upcoming.filter((s) => s.kind === "consultation" && !s.cancelled).length;
    if (open + args.count > MAX_OPEN_SLOTS) fail("limit_reached");

    for (let i = 0; i < args.count; i++) {
      const courseId = await ctx.db.insert("courses", {
        scholarId: scholar._id,
        kind: "consultation",
        title: "Consultation",
        description: "",
        subject: "other",
        language: args.language,
        priceXof: args.priceXof,
        capacity: 1,
        openToChildren: false,
        status: "published",
        createdAt: now,
        updatedAt: now,
      });
      const session = {
        courseId,
        scholarId: scholar._id,
        kind: "consultation" as const,
        title: "Consultation",
        startsAt: args.startsAt + i * args.durationMinutes * MINUTE,
        durationMinutes: args.durationMinutes,
        cancelled: false,
      };
      const _id = await ctx.db.insert("liveSessions", session);
      await scheduleReminder(ctx, { _id, ...session });
    }
    await audit(ctx, user._id, "consultation.opened", "scholar", scholar._id, `${args.count} × ${args.priceXof} XOF`);
  },
});

/**
 * Withdraws a slot. Unpaid and free bookings end here. Where money was sent the
 * booking stays as it is, for an admin to refund.
 */
export const cancel = mutation({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }) => {
    const { user, scholar } = await requireApprovedScholar(ctx);
    const session = await ctx.db.get(sessionId);
    if (!session || session.kind !== "consultation") fail("not_found");
    if (session.scholarId !== scholar._id) fail("forbidden");
    if (session.cancelled) fail("invalid_state");
    const now = Date.now();
    await ctx.db.patch(sessionId, { cancelled: true });
    await ctx.db.patch(session.courseId, { status: "archived", updatedAt: now });

    for (const e of await enrolmentsOfCourse(ctx, session.courseId)) {
      if (e.status !== "awaiting_payment" && e.status !== "confirmed") continue;
      await notify(ctx, e.userId, "cancelled", `/live-courses/${session.courseId}`);
      const payment = await ctx.db
        .query("coursePayments")
        .withIndex("enrolmentId", (q) => q.eq("enrolmentId", e._id))
        .unique();
      if (payment && (payment.status === "submitted" || payment.status === "confirmed")) continue;
      await ctx.db.patch(e._id, { status: "cancelled", updatedAt: now });
      if (payment) await ctx.db.patch(payment._id, { status: "cancelled" });
    }
    await recheckCalls(ctx, session.courseId);
    await audit(ctx, user._id, "consultation.cancelled", "course", session.courseId);
  },
});

/** Free slots, soonest first, for everyone or for one scholar. */
export const available = query({
  args: { scholarId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const only = args.scholarId === undefined ? undefined : ctx.db.normalizeId("scholars", args.scholarId);
    if (only === null) return [];
    const sessions = only
      ? await ctx.db
          .query("liveSessions")
          .withIndex("scholarId_startsAt", (q) => q.eq("scholarId", only).gt("startsAt", now))
          .take(200)
      : await ctx.db
          .query("liveSessions")
          .withIndex("kind_startsAt", (q) => q.eq("kind", "consultation").gt("startsAt", now))
          .take(300);

    const scholars = new Map<Id<"scholars">, Doc<"scholars"> | null>();
    const out = [];
    for (const s of sessions) {
      if (s.kind !== "consultation" || s.cancelled) continue;
      if (!scholars.has(s.scholarId)) scholars.set(s.scholarId, await ctx.db.get(s.scholarId));
      const scholar = scholars.get(s.scholarId);
      if (scholar?.status !== "approved") continue;
      const course = await ctx.db.get(s.courseId);
      if (course?.status !== "published") continue;
      if (bookableUntil("consultation", course.priceXof, s.startsAt) <= now) continue;
      if ((await seatsTaken(ctx, course._id, now)) > 0) continue;
      out.push({
        courseId: course._id,
        scholarId: scholar._id,
        scholarName: scholar.displayName,
        city: scholar.city,
        language: course.language,
        priceXof: course.priceXof,
        startsAt: s.startsAt,
        durationMinutes: s.durationMinutes,
      });
    }
    return out;
  },
});
