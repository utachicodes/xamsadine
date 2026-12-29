// Admin-only: vetting, payment confirmation, payouts, fee, suspension, reports.
// Every function starts with requireTeachingAdmin and every change is audited.
import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { audit, confirmedSeats, getSettings, requireTeachingAdmin, scholarOf, sessionsOf } from "./access";
import { recheckCalls, recheckScholarCalls } from "./calls";
import { fail } from "./errors";
import { livekitServer } from "./livekit";
import {
  cleanPhone,
  cleanReference,
  cleanText,
  isWholeNumberBetween,
  MAX_FEE_BPS,
  OPERATORS,
  seatHoldMs,
} from "./model";
import { notify } from "./notify";
import { isReferenceUsed, isTooLate, settlePayment } from "./payments/provider";

const operator = v.union(...OPERATORS.map((o) => v.literal(o)));

const requireNote = (value: string) => cleanText(value, 3, 500) ?? fail("invalid_input", "note");

// ── Scholar vetting ─────────────────────────────────────────────────────────

export const reviewScholar = mutation({
  args: {
    scholarId: v.id("scholars"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
    note: v.string(),
    // The version of the application the admin actually read.
    seenUpdatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const scholar = await ctx.db.get(args.scholarId);
    if (!scholar) fail("not_found");
    if (scholar.userId === admin._id) fail("self_review");
    if (scholar.status !== "pending" || scholar.updatedAt !== args.seenUpdatedAt) fail("invalid_state");
    // The note records who vouched and how it was checked.
    const note = requireNote(args.note);
    const now = Date.now();
    await ctx.db.patch(scholar._id, {
      status: args.decision,
      reviewNote: note,
      reviewedBy: admin._id,
      reviewedAt: now,
      updatedAt: now,
    });
    await audit(ctx, admin._id, `scholar.${args.decision}`, "scholar", scholar._id, note);
  },
});

/** Hides all their courses, ends running calls, and stops enrolments and payouts. */
export const setScholarSuspended = mutation({
  args: { scholarId: v.id("scholars"), suspended: v.boolean(), note: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const scholar = await ctx.db.get(args.scholarId);
    if (!scholar) fail("not_found");
    if (scholar.userId === admin._id) fail("self_review");
    if (scholar.status !== (args.suspended ? "approved" : "suspended")) fail("invalid_state");
    const note = requireNote(args.note);
    await ctx.db.patch(scholar._id, {
      status: args.suspended ? "suspended" : "approved",
      reviewNote: note,
      updatedAt: Date.now(),
    });
    if (args.suspended) await recheckScholarCalls(ctx, scholar);
    await audit(ctx, admin._id, args.suspended ? "scholar.suspended" : "scholar.reinstated", "scholar", scholar._id, note);
  },
});

/** A reinstated course returns as a draft: the scholar decides to republish. */
export const setCourseSuspended = mutation({
  args: { courseId: v.id("courses"), suspended: v.boolean(), note: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const course = await ctx.db.get(args.courseId);
    if (!course) fail("not_found");
    if (args.suspended === (course.status === "suspended")) fail("invalid_state");
    const note = requireNote(args.note);
    await ctx.db.patch(course._id, { status: args.suspended ? "suspended" : "draft", updatedAt: Date.now() });
    if (args.suspended) await recheckCalls(ctx, course._id);
    await audit(ctx, admin._id, args.suspended ? "course.suspended" : "course.reinstated", "course", course._id, note);
  },
});

// ── Payments ────────────────────────────────────────────────────────────────

/** Never for the admin's own purchase or their own course. */
async function requireOtherPartysPayment(ctx: QueryCtx, adminId: Id<"users">, paymentId: Id<"coursePayments">) {
  const payment = await ctx.db.get(paymentId);
  if (!payment) fail("not_found");
  const course = await ctx.db.get(payment.courseId);
  const own = await scholarOf(ctx, adminId);
  if (payment.userId === adminId || (own && course?.scholarId === own._id)) fail("self_review");
  return payment;
}

export const confirmPayment = mutation({
  args: { paymentId: v.id("coursePayments"), receivedAmountXof: v.number() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const payment = await requireOtherPartysPayment(ctx, admin._id, args.paymentId);
    await settlePayment(ctx, payment, admin._id, args.receivedAmountXof);
  },
});

/** Money not found. The learner keeps the seat for a while and may resubmit. */
export const rejectPayment = mutation({
  args: { paymentId: v.id("coursePayments"), note: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const payment = await requireOtherPartysPayment(ctx, admin._id, args.paymentId);
    if (payment.status !== "submitted") fail("invalid_state");
    const note = requireNote(args.note);
    const now = Date.now();
    await ctx.db.patch(payment._id, { status: "rejected", decidedBy: admin._id, decidedAt: now, decisionNote: note });
    const course = await ctx.db.get(payment.courseId);
    await ctx.db.patch(payment.enrolmentId, { holdUntil: now + seatHoldMs(course?.kind ?? "course"), updatedAt: now });
    await notify(ctx, payment.userId, "payment_rejected", `/live-courses/${payment.courseId}`);
    await audit(ctx, admin._id, "payment.rejected", "payment", payment._id, note);
  },
});

/**
 * Records that money received was sent back (by hand, outside the app). Removes
 * the learner's access and takes the amount out of the scholar's earnings.
 */
export const refundPayment = mutation({
  args: { paymentId: v.id("coursePayments"), refundReference: v.string(), note: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const payment = await requireOtherPartysPayment(ctx, admin._id, args.paymentId);
    if (payment.status !== "confirmed" && payment.status !== "submitted") fail("invalid_state");
    const note = requireNote(args.note);
    const reference = cleanReference(args.refundReference) ?? fail("invalid_input", "reference");
    const now = Date.now();
    await ctx.db.patch(payment._id, { status: "refunded", decidedBy: admin._id, decidedAt: now, decisionNote: note });
    await ctx.db.patch(payment.enrolmentId, { status: "refunded", updatedAt: now });
    await recheckCalls(ctx, payment.courseId);
    await audit(ctx, admin._id, "payment.refunded", "payment", payment._id, `${reference}: ${note}`);
  },
});

/** Records money already sent to a scholar. Cannot exceed what they are owed. */
export const recordPayout = mutation({
  args: { scholarId: v.id("scholars"), amountXof: v.number(), operator, reference: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const scholar = await ctx.db.get(args.scholarId);
    if (!scholar) fail("not_found");
    if (scholar.userId === admin._id) fail("self_review");
    if (scholar.status !== "approved") fail("not_approved_scholar");
    const reference = cleanReference(args.reference) ?? fail("invalid_input", "reference");
    const balance = await scholarBalance(ctx, scholar._id);
    if (!isWholeNumberBetween(args.amountXof, 1, Number.MAX_SAFE_INTEGER)) fail("invalid_input", "amountXof");
    if (args.amountXof > balance) fail("exceeds_balance");
    const earlier = await ctx.db
      .query("scholarPayouts")
      .withIndex("scholarId", (q) => q.eq("scholarId", scholar._id))
      .collect();
    if (earlier.some((p) => p.operator === args.operator && p.reference === reference)) fail("duplicate_reference");
    const id = await ctx.db.insert("scholarPayouts", {
      scholarId: scholar._id,
      amountXof: args.amountXof,
      operator: args.operator,
      reference,
      recordedBy: admin._id,
      createdAt: Date.now(),
    });
    await audit(ctx, admin._id, "payout.recorded", "payout", id, `${args.amountXof} XOF, ${args.operator} ${reference}`);
  },
});

async function scholarBalance(ctx: QueryCtx, scholarId: Id<"scholars">) {
  const confirmed = await ctx.db
    .query("enrolments")
    .withIndex("scholarId_status", (q) => q.eq("scholarId", scholarId).eq("status", "confirmed"))
    .collect();
  const payouts = await ctx.db
    .query("scholarPayouts")
    .withIndex("scholarId", (q) => q.eq("scholarId", scholarId))
    .collect();
  return (
    confirmed.reduce((sum, e) => sum + e.scholarNetXof, 0) - payouts.reduce((sum, p) => sum + p.amountXof, 0)
  );
}

// ── Settings and reports ────────────────────────────────────────────────────

export const saveSettings = mutation({
  args: {
    platformFeeBps: v.number(),
    collectionAccounts: v.array(v.object({ operator, number: v.string(), accountName: v.string() })),
  },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    if (!isWholeNumberBetween(args.platformFeeBps, 0, MAX_FEE_BPS)) fail("invalid_input", "platformFeeBps");
    if (args.collectionAccounts.length > 5) fail("limit_reached");
    const collectionAccounts = args.collectionAccounts.map((a) => ({
      operator: a.operator,
      number: cleanPhone(a.number) ?? fail("invalid_input", "number"),
      accountName: cleanText(a.accountName, 2, 80) ?? fail("invalid_input", "accountName"),
    }));
    const value = { platformFeeBps: args.platformFeeBps, collectionAccounts, updatedBy: admin._id, updatedAt: Date.now() };
    const row = await ctx.db
      .query("teachingSettings")
      .withIndex("key", (q) => q.eq("key", "default"))
      .unique();
    if (row) await ctx.db.patch(row._id, value);
    else await ctx.db.insert("teachingSettings", { key: "default", ...value });
    await audit(
      ctx,
      admin._id,
      "settings.saved",
      "settings",
      "default",
      `fee ${args.platformFeeBps} bps; accounts ${collectionAccounts.map((a) => `${a.operator} ${a.number}`).join(", ") || "none"}`,
    );
  },
});

export const closeReport = mutation({
  args: {
    reportId: v.id("teachingReports"),
    status: v.union(v.literal("resolved"), v.literal("dismissed")),
    resolution: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireTeachingAdmin(ctx);
    const report = await ctx.db.get(args.reportId);
    if (!report) fail("not_found");
    if (report.status !== "open") fail("invalid_state");
    const resolution = requireNote(args.resolution);
    await ctx.db.patch(report._id, { status: args.status, resolution, handledBy: admin._id, handledAt: Date.now() });
    await audit(ctx, admin._id, `report.${args.status}`, "report", report._id, resolution);
  },
});

// ── Queues ──────────────────────────────────────────────────────────────────

export const overview = query({
  args: {},
  handler: async (ctx) => {
    await requireTeachingAdmin(ctx);
    const contact = async (userId: Id<"users">) => {
      const user = await ctx.db.get(userId);
      return { name: user?.fullName ?? user?.name ?? "", email: user?.email ?? "" };
    };

    const scholars = [];
    for (const s of await ctx.db.query("scholars").order("desc").take(200)) {
      scholars.push({ ...s, account: await contact(s.userId), balanceXof: await scholarBalance(ctx, s._id) });
    }

    const payments = [];
    const withMoney = [];
    for (const status of ["submitted", "confirmed"] as const) {
      withMoney.push(
        ...(await ctx.db
          .query("coursePayments")
          .withIndex("status", (q) => q.eq("status", status))
          .order("desc")
          .take(100)),
      );
    }
    for (const p of withMoney) {
      const course = await ctx.db.get(p.courseId);
      payments.push({
        ...p,
        courseTitle: course?.title ?? "",
        courseAvailable: course?.status === "published" && !(await isTooLate(ctx, course, Date.now())),
        // The scholar withdrew a slot that was already paid for.
        refundDue: course?.kind === "consultation" && course.status === "archived",
        sessionAt: course?.kind === "consultation" ? ((await sessionsOf(ctx, course._id))[0]?.startsAt ?? null) : null,
        courseFull: course ? (await confirmedSeats(ctx, course._id)) >= course.capacity : false,
        duplicateReference: p.referenceKey ? await isReferenceUsed(ctx, p.referenceKey, p._id) : false,
        payer: await contact(p.userId),
      });
    }

    const courses = [];
    for (const c of await ctx.db
      .query("courses")
      .withIndex("kind_status", (q) => q.eq("kind", "course"))
      .order("desc")
      .take(200)) {
      const scholar = await ctx.db.get(c.scholarId);
      courses.push({
        _id: c._id,
        title: c.title,
        status: c.status,
        priceXof: c.priceXof,
        scholarName: scholar?.displayName ?? "",
      });
    }

    const reports = [];
    for (const r of await ctx.db
      .query("teachingReports")
      .withIndex("status", (q) => q.eq("status", "open"))
      .take(100)) {
      const courseId = r.targetType === "course" ? ctx.db.normalizeId("courses", r.targetId) : null;
      const scholarId = r.targetType === "scholar" ? ctx.db.normalizeId("scholars", r.targetId) : null;
      const targetName = courseId
        ? (await ctx.db.get(courseId))?.title
        : scholarId
          ? (await ctx.db.get(scholarId))?.displayName
          : "";
      reports.push({ ...r, targetName: targetName ?? "", reporter: await contact(r.reporterUserId) });
    }

    return {
      settings: await getSettings(ctx),
      callsConfigured: livekitServer() !== null,
      scholars,
      payments,
      courses,
      reports,
      audit: await ctx.db.query("teachingAudit").order("desc").take(50),
    };
  },
});
