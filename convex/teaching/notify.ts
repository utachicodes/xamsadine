// Push messages for the teaching portal. They appear on lock screens, so they
// never say who a consultation is with or what it is about.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { enrolmentsOfCourse } from "./access";
import { callWindow } from "./model";

const MESSAGES = {
  booked: { en: "You have a new confirmed booking.", fr: "Vous avez une nouvelle réservation confirmée." },
  confirmed: { en: "Your place is confirmed.", fr: "Votre place est confirmée." },
  payment_rejected: { en: "We could not find your payment. Please check it.", fr: "Nous n’avons pas trouvé votre paiement. Vérifiez-le." },
  cancelled: { en: "A session has been cancelled.", fr: "Une séance a été annulée." },
  rescheduled: { en: "A session has moved to a new time.", fr: "Une séance a changé d’horaire." },
  soon: { en: "Your session starts in 10 minutes.", fr: "Votre séance commence dans 10 minutes." },
} as const;

export async function notify(ctx: MutationCtx, userId: Id<"users">, message: keyof typeof MESSAGES, url: string) {
  const settings = await ctx.db
    .query("notificationSettings")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .first();
  const devices = await ctx.db
    .query("pushSubscriptions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .take(10);
  for (const { endpoint, p256dh, auth } of devices) {
    await ctx.scheduler.runAfter(0, internal.webPush.sendPush, {
      endpoint,
      p256dh,
      auth,
      title: "XamSaDine",
      body: MESSAGES[message][settings?.language === "fr" ? "fr" : "en"],
      tag: `teaching-${message}`,
      url,
    });
  }
}

export async function notifyLearners(ctx: MutationCtx, courseId: Id<"courses">, message: keyof typeof MESSAGES, url: string) {
  const confirmed = (await enrolmentsOfCourse(ctx, courseId)).filter((e) => e.status === "confirmed");
  const accounts = new Set(confirmed.map((e) => e.userId));
  for (const userId of accounts) await notify(ctx, userId, message, url);
  return accounts.size;
}

/** Schedule when a session is created or moved; `remind` ignores stale ones. */
export async function scheduleReminder(ctx: MutationCtx, session: Pick<Doc<"liveSessions">, "_id" | "startsAt" | "durationMinutes">) {
  await ctx.scheduler.runAt(callWindow(session).opensAt, internal.teaching.notify.remind, {
    sessionId: session._id,
    startsAt: session.startsAt,
  });
}

export const remind = internalMutation({
  args: { sessionId: v.id("liveSessions"), startsAt: v.number() },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.cancelled || session.startsAt !== args.startsAt) return;
    const course = await ctx.db.get(session.courseId);
    const scholar = await ctx.db.get(session.scholarId);
    if (!course || course.status === "suspended" || scholar?.status !== "approved") return;
    const url = `/call/${session._id}`;
    if ((await notifyLearners(ctx, course._id, "soon", url)) > 0) await notify(ctx, scholar.userId, "soon", url);
  },
});
