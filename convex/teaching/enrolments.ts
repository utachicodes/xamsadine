import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import { audit, bookableSessionOf, getSettings, requireUser, seatsTaken, sessionsOf, viewer } from "./access";
import { recheckCalls } from "./calls";
import { fail } from "./errors";
import {
  ageFromBirthYear,
  CHILD_MAX_AGE,
  CHILD_MIN_AGE,
  cleanText,
  HOLD_UNTIL_DECIDED,
  isWholeNumberBetween,
  OPERATORS,
  seatHoldMs,
  splitFee,
} from "./model";
import { notify } from "./notify";
import { manualMobileMoney } from "./payments/provider";

// An adult enrols themselves, or a parent/guardian enrols a child.
const learner = v.union(
  v.object({ kind: v.literal("self"), isAdult: v.boolean() }),
  v.object({
    kind: v.literal("child"),
    firstName: v.string(),
    birthYear: v.number(),
    guardianConsent: v.boolean(),
  }),
);

export const enrol = mutation({
  // The note is for a consultation: what the person would like to talk about.
  args: { courseId: v.id("courses"), learner, note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await rateLimiter.limit(ctx, "teachingEnrol", { key: user._id, throws: true });

    const course = await ctx.db.get(args.courseId);
    const scholar = course ? await ctx.db.get(course.scholarId) : null;
    if (!course || course.status !== "published" || scholar?.status !== "approved") {
      fail("course_unavailable");
    }
    if (scholar.userId === user._id) fail("own_course");

    const now = Date.now();
    if (!(await bookableSessionOf(ctx, course, now))) fail("course_unavailable");
    const bookingNote =
      course.kind === "consultation" && args.note?.trim()
        ? (cleanText(args.note, 1, 1000) ?? fail("invalid_input", "note"))
        : undefined;
    let learnerKey = "self";
    let child: { childFirstName: string; childBirthYear: number } | undefined;
    if (args.learner.kind === "self") {
      if (!args.learner.isAdult) fail("adult_required");
    } else {
      if (!args.learner.guardianConsent) fail("guardian_consent_required");
      if (!course.openToChildren) fail("child_not_allowed");
      const firstName = cleanText(args.learner.firstName, 1, 40) ?? fail("invalid_input", "childFirstName");
      const year = args.learner.birthYear;
      if (!isWholeNumberBetween(ageFromBirthYear(year, now), CHILD_MIN_AGE, CHILD_MAX_AGE)) {
        fail("invalid_input", "childBirthYear");
      }
      child = { childFirstName: firstName, childBirthYear: year };
      learnerKey = `child:${firstName.toLowerCase()}:${year}`;
    }

    const mine = await ctx.db
      .query("enrolments")
      .withIndex("userId_courseId", (q) => q.eq("userId", user._id).eq("courseId", course._id))
      .collect();
    const active = mine.filter((e) => e.status === "awaiting_payment" || e.status === "confirmed");
    if (active.some((e) => e.learnerKey === learnerKey)) fail("already_enrolled");
    // One household cannot hold a whole class without paying.
    if (active.length >= 6) fail("limit_reached");
    if ((await seatsTaken(ctx, course._id, now)) >= course.capacity) fail("course_full");

    const { platformFeeBps, collectionAccounts } = await getSettings(ctx);
    const free = course.priceXof === 0;
    if (!free && !manualMobileMoney.isOpen({ collectionAccounts })) fail("payments_not_open");

    // Price and fee are fixed now: later changes do not alter this agreement.
    const enrolmentId = await ctx.db.insert("enrolments", {
      courseId: course._id,
      scholarId: course.scholarId,
      userId: user._id,
      learnerKind: args.learner.kind,
      learnerKey,
      ...child,
      bookingNote,
      consentAt: now,
      status: free ? "confirmed" : "awaiting_payment",
      holdUntil: now + seatHoldMs(course.kind),
      priceXof: course.priceXof,
      feeBps: platformFeeBps,
      ...splitFee(course.priceXof, platformFeeBps),
      createdAt: now,
      updatedAt: now,
      ...(free ? { confirmedAt: now } : {}),
    });

    if (!free) {
      await ctx.db.insert("coursePayments", {
        enrolmentId,
        courseId: course._id,
        userId: user._id,
        provider: manualMobileMoney.id,
        status: "awaiting_submission",
        amountXof: course.priceXof,
        createdAt: now,
      });
    } else {
      await notify(ctx, scholar.userId, "booked", "/teach");
    }
    return enrolmentId;
  },
});

/**
 * The payer says "I sent the money, here is the receipt number". This queues the
 * payment for an admin; it never confirms anything.
 */
export const submitPayment = mutation({
  args: {
    enrolmentId: v.id("enrolments"),
    operator: v.union(...OPERATORS.map((o) => v.literal(o))),
    reference: v.string(),
    payerPhone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await rateLimiter.limit(ctx, "teachingPayment", { key: user._id, throws: true });
    const enrolment = await ctx.db.get(args.enrolmentId);
    if (!enrolment) fail("not_found");
    if (enrolment.userId !== user._id) fail("forbidden");
    if (enrolment.status !== "awaiting_payment") fail("invalid_state");

    const payment = await ctx.db
      .query("coursePayments")
      .withIndex("enrolmentId", (q) => q.eq("enrolmentId", enrolment._id))
      .unique();
    if (!payment || (payment.status !== "awaiting_submission" && payment.status !== "rejected")) {
      fail("invalid_state");
    }

    // Money may already have left the payer's phone, so a declaration is
    // accepted even if the course has since closed: an admin can then refund it.
    const declared = manualMobileMoney.parseDeclaration(args, await getSettings(ctx));
    const now = Date.now();
    await ctx.db.patch(payment._id, { ...declared, status: "submitted", submittedAt: now });
    await ctx.db.patch(enrolment._id, { holdUntil: HOLD_UNTIL_DECIDED, updatedAt: now });
    await audit(
      ctx,
      user._id,
      "payment.submitted",
      "payment",
      payment._id,
      `${payment.amountXof} XOF, ${declared.operator} ${declared.reference}`,
    );
  },
});

/** Only before any money is declared. After that, an admin has to refund. */
export const cancel = mutation({
  args: { enrolmentId: v.id("enrolments") },
  handler: async (ctx, { enrolmentId }) => {
    const user = await requireUser(ctx);
    const enrolment = await ctx.db.get(enrolmentId);
    if (!enrolment) fail("not_found");
    if (enrolment.userId !== user._id) fail("forbidden");

    const payment = await ctx.db
      .query("coursePayments")
      .withIndex("enrolmentId", (q) => q.eq("enrolmentId", enrolmentId))
      .unique();
    const freeSeat = enrolment.status === "confirmed" && enrolment.priceXof === 0;
    const unpaid =
      enrolment.status === "awaiting_payment" &&
      (payment?.status === "awaiting_submission" || payment?.status === "rejected");
    if (!freeSeat && !unpaid) fail("invalid_state");

    await ctx.db.patch(enrolmentId, { status: "cancelled", updatedAt: Date.now() });
    await recheckCalls(ctx, enrolment.courseId);
    if (payment) {
      await ctx.db.patch(payment._id, { status: "cancelled" });
      await audit(ctx, user._id, "payment.cancelled", "payment", payment._id);
    }
  },
});

/** The learner's own list, with the next session to attend. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await viewer(ctx);
    if (!user) return [];
    const enrolments = await ctx.db
      .query("enrolments")
      .withIndex("userId", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(100);
    const now = Date.now();
    const out = [];
    for (const e of enrolments) {
      if (e.status === "cancelled") continue;
      const course = await ctx.db.get(e.courseId);
      // Still listed while it is running.
      const upcoming = (await sessionsOf(ctx, e.courseId)).find(
        (s) => !s.cancelled && s.startsAt + s.durationMinutes * 60_000 > now,
      );
      const payment = await ctx.db
        .query("coursePayments")
        .withIndex("enrolmentId", (q) => q.eq("enrolmentId", e._id))
        .unique();
      out.push({
        _id: e._id,
        courseId: e.courseId,
        courseTitle: course?.title ?? "",
        kind: course?.kind ?? "course",
        next: upcoming ? { sessionId: upcoming._id, startsAt: upcoming.startsAt } : null,
        status: e.status,
        paymentStatus: payment?.status ?? null,
        childFirstName: e.childFirstName ?? null,
        priceXof: e.priceXof,
      });
    }
    return out;
  },
});
