import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import {
  audit,
  enrolmentsOfCourse,
  getSettings,
  ownProfile,
  publicScholar,
  requireUser,
  scholarOf,
  sessionsOf,
  viewer,
} from "./access";
import { fail } from "./errors";
import { ageFromBirthYear, cleanPhone, cleanText, SUBJECTS, TEACHING_LANGUAGES } from "./model";

const subject = v.union(...SUBJECTS.map((s) => v.literal(s)));
const teachingLanguage = v.union(...TEACHING_LANGUAGES.map((l) => v.literal(l)));

const profileArgs = {
  displayName: v.string(),
  bio: v.string(),
  qualifications: v.string(),
  references: v.string(),
  subjects: v.array(subject),
  languages: v.array(teachingLanguage),
  city: v.string(),
  phone: v.string(),
};

/**
 * Apply to teach, or edit your own profile. A rejected scholar re-enters the
 * queue. Once approved, the name and qualifications an admin checked are locked.
 */
export const saveProfile = mutation({
  args: { ...profileArgs, isAdult: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!args.isAdult) fail("adult_required");
    await rateLimiter.limit(ctx, "teachingProfile", { key: user._id, throws: true });

    const text = (value: string, min: number, max: number, field: string) =>
      cleanText(value, min, max) ?? fail("invalid_input", field);
    const profile = {
      displayName: text(args.displayName, 3, 80, "displayName"),
      bio: text(args.bio, 20, 1500, "bio"),
      qualifications: text(args.qualifications, 20, 1500, "qualifications"),
      references: text(args.references, 5, 1000, "references"),
      city: text(args.city, 2, 80, "city"),
      phone: cleanPhone(args.phone) ?? fail("invalid_input", "phone"),
      subjects: [...new Set(args.subjects)],
      languages: [...new Set(args.languages)],
    };
    if (profile.subjects.length === 0) fail("invalid_input", "subjects");
    if (profile.languages.length === 0) fail("invalid_input", "languages");

    const now = Date.now();
    const existing = await scholarOf(ctx, user._id);
    if (!existing) {
      const id = await ctx.db.insert("scholars", {
        ...profile,
        userId: user._id,
        status: "pending",
        adultAttestedAt: now,
        appliedAt: now,
        updatedAt: now,
      });
      await audit(ctx, user._id, "scholar.applied", "scholar", id);
      return id;
    }

    if (existing.status === "suspended") fail("forbidden");
    if (existing.status === "approved") {
      const changed =
        profile.displayName !== existing.displayName || profile.qualifications !== existing.qualifications;
      if (changed) fail("invalid_state", "locked_after_approval");
    }
    await ctx.db.patch(existing._id, {
      ...profile,
      status: existing.status === "rejected" ? "pending" : existing.status,
      updatedAt: now,
    });
    // The phone is where payouts go, so a change is worth noticing.
    const detail = profile.phone !== existing.phone ? "phone changed" : "";
    await audit(ctx, user._id, "scholar.updated", "scholar", existing._id, detail);
    return existing._id;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await viewer(ctx);
    const scholar = user ? await scholarOf(ctx, user._id) : null;
    return scholar ? ownProfile(scholar) : null;
  },
});

/** Public profile. Only approved scholars exist as far as visitors know. */
export const profile = query({
  args: { scholarId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("scholars", args.scholarId);
    const scholar = id ? await ctx.db.get(id) : null;
    if (!scholar || scholar.status !== "approved") return null;
    const courses = await ctx.db
      .query("courses")
      .withIndex("scholarId", (q) => q.eq("scholarId", scholar._id))
      .collect();
    return {
      ...publicScholar(scholar),
      courses: courses
        .filter((c) => c.status === "published")
        .map((c) => ({ _id: c._id, title: c.title, subject: c.subject, language: c.language, priceXof: c.priceXof })),
    };
  },
});

/**
 * Everything the teacher sees: own courses, confirmed learners (first names
 * only, never contacts) and the money ledger with the platform fee on each line.
 */
export const dashboard = query({
  args: {},
  handler: async (ctx) => {
    const user = await viewer(ctx);
    if (!user) return null;
    const scholar = await scholarOf(ctx, user._id);
    if (!scholar || (scholar.status !== "approved" && scholar.status !== "suspended")) return null;

    const now = Date.now();
    const { platformFeeBps } = await getSettings(ctx);
    const courses = await ctx.db
      .query("courses")
      .withIndex("scholarId", (q) => q.eq("scholarId", scholar._id))
      .order("desc")
      .collect();

    const ledger = [];
    const courseViews = [];
    for (const course of courses) {
      const enrolments = await enrolmentsOfCourse(ctx, course._id);
      const learners = [];
      for (const e of enrolments) {
        if (e.status === "confirmed" || e.status === "refunded") {
          ledger.push({
            enrolmentId: e._id,
            courseTitle: course.title,
            status: e.status,
            priceXof: e.priceXof,
            feeBps: e.feeBps,
            platformFeeXof: e.platformFeeXof,
            scholarNetXof: e.scholarNetXof,
            at: e.confirmedAt ?? e.createdAt,
          });
        }
        if (e.status !== "confirmed") continue;
        if (e.learnerKind === "child") {
          learners.push({
            enrolmentId: e._id,
            firstName: e.childFirstName ?? "",
            childAge: ageFromBirthYear(e.childBirthYear ?? 0, now),
          });
        } else {
          const learner = await ctx.db.get(e.userId);
          const name = (learner?.fullName ?? learner?.name ?? "").split("@")[0].trim().split(/\s+/)[0];
          learners.push({ enrolmentId: e._id, firstName: name, childAge: null });
        }
      }
      courseViews.push({
        ...course,
        sessions: (await sessionsOf(ctx, course._id)).map((s) => ({
          _id: s._id,
          title: s.title,
          startsAt: s.startsAt,
          durationMinutes: s.durationMinutes,
          meetingUrl: s.meetingUrl,
          cancelled: s.cancelled,
        })),
        learners,
        awaitingPayment: enrolments.filter((e) => e.status === "awaiting_payment" && e.holdUntil > now).length,
      });
    }

    const payouts = await ctx.db
      .query("scholarPayouts")
      .withIndex("scholarId", (q) => q.eq("scholarId", scholar._id))
      .order("desc")
      .collect();

    const earned = ledger.filter((l) => l.status === "confirmed");
    const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);
    const netXof = sum(earned, (l) => l.scholarNetXof);
    const paidOutXof = sum(payouts, (p) => p.amountXof);

    return {
      scholar: ownProfile(scholar),
      platformFeeBps,
      courses: courseViews,
      ledger: ledger.sort((a, b) => b.at - a.at),
      payouts: payouts.map((p) => ({
        _id: p._id,
        amountXof: p.amountXof,
        operator: p.operator,
        reference: p.reference,
        createdAt: p.createdAt,
      })),
      totals: {
        grossXof: sum(earned, (l) => l.priceXof),
        platformFeeXof: sum(earned, (l) => l.platformFeeXof),
        netXof,
        paidOutXof,
        balanceXof: netXof - paidOutXof,
      },
    };
  },
});
