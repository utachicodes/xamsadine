// Authorization and audit helpers shared by every teaching function.
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";
import { bookableUntil } from "./model";

export async function viewer(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const userId = await getAuthUserId(ctx);
  return userId ? await ctx.db.get(userId) : null;
}

export async function requireUser(ctx: QueryCtx): Promise<Doc<"users">> {
  return (await viewer(ctx)) ?? fail("sign_in_required");
}

export function isAdmin(user: Doc<"users">): boolean {
  return user.role === "admin" || user.role === "system";
}

/** Vetting, money and suspension are admin-only (moderators are not enough). */
export async function requireTeachingAdmin(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  return isAdmin(user) ? user : fail("forbidden");
}

export async function scholarOf(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"scholars"> | null> {
  return await ctx.db
    .query("scholars")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .unique();
}

export async function requireApprovedScholar(ctx: QueryCtx) {
  const user = await requireUser(ctx);
  const scholar = await scholarOf(ctx, user._id);
  if (!scholar || scholar.status !== "approved") fail("not_approved_scholar");
  return { user, scholar };
}

/** First name only: learners never see or show a full name or an email. */
export async function learnerFirstName(ctx: QueryCtx, enrolment: Doc<"enrolments">): Promise<string> {
  if (enrolment.learnerKind === "child") return enrolment.childFirstName ?? "";
  const user = await ctx.db.get(enrolment.userId);
  return (user?.fullName ?? user?.name ?? "").split("@")[0].trim().split(/\s+/)[0];
}

/** The caller must be an approved scholar AND own this course. */
export async function requireOwnCourse(ctx: QueryCtx, courseId: Id<"courses">) {
  const { user, scholar } = await requireApprovedScholar(ctx);
  const course = await ctx.db.get(courseId);
  if (!course) fail("not_found");
  if (course.scholarId !== scholar._id) fail("forbidden");
  return { user, scholar, course };
}

export async function audit(
  ctx: MutationCtx,
  actorUserId: Id<"users">,
  action: string,
  targetType: "scholar" | "course" | "payment" | "payout" | "settings" | "report" | "call",
  targetId: string,
  detail = "",
) {
  await ctx.db.insert("teachingAudit", { actorUserId, action, targetType, targetId, detail, at: Date.now() });
}

export async function getSettings(ctx: QueryCtx) {
  const row = await ctx.db
    .query("teachingSettings")
    .withIndex("key", (q) => q.eq("key", "default"))
    .unique();
  return {
    platformFeeBps: row?.platformFeeBps ?? 0,
    collectionAccounts: row?.collectionAccounts ?? [],
  };
}

/** What anyone may see about a scholar. Phone, references and review notes stay private. */
export function publicScholar(scholar: Doc<"scholars">) {
  return {
    _id: scholar._id,
    displayName: scholar.displayName,
    bio: scholar.bio,
    qualifications: scholar.qualifications,
    subjects: scholar.subjects,
    languages: scholar.languages,
    city: scholar.city,
  };
}

/** A scholar's own record. Admin notes reach them only to explain a rejection. */
export function ownProfile(scholar: Doc<"scholars">) {
  const { reviewNote, reviewedBy: _reviewedBy, ...rest } = scholar;
  return { ...rest, reviewNote: scholar.status === "rejected" ? reviewNote : undefined };
}

export async function sessionsOf(ctx: QueryCtx, courseId: Id<"courses">) {
  return await ctx.db
    .query("liveSessions")
    .withIndex("courseId_startsAt", (q) => q.eq("courseId", courseId))
    .collect();
}

/** The first session that can still be sold, if any. */
export async function bookableSessionOf(ctx: QueryCtx, course: Doc<"courses">, now: number) {
  return (
    (await sessionsOf(ctx, course._id)).find(
      (s) => !s.cancelled && bookableUntil(course.kind, course.priceXof, s.startsAt) > now,
    ) ?? null
  );
}

/** The first session still ahead, if any. */
export async function nextSessionOf(ctx: QueryCtx, courseId: Id<"courses">, now: number) {
  return (await sessionsOf(ctx, courseId)).find((s) => !s.cancelled && s.startsAt > now) ?? null;
}

export async function enrolmentsOfCourse(ctx: QueryCtx, courseId: Id<"courses">) {
  return await ctx.db
    .query("enrolments")
    .withIndex("courseId", (q) => q.eq("courseId", courseId))
    .collect();
}

export async function confirmedSeats(ctx: QueryCtx, courseId: Id<"courses">) {
  return (await enrolmentsOfCourse(ctx, courseId)).filter((e) => e.status === "confirmed").length;
}

/** Confirmed learners plus unpaid ones whose hold has not expired. */
export async function seatsTaken(ctx: QueryCtx, courseId: Id<"courses">, now: number) {
  const enrolments = await enrolmentsOfCourse(ctx, courseId);
  return enrolments.filter(
    (e) => e.status === "confirmed" || (e.status === "awaiting_payment" && e.holdUntil > now),
  ).length;
}
