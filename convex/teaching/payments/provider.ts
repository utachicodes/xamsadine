// Server-side payment provider boundary.
//
// Rule: an enrolment is only ever marked paid by `settlePayment` below. No
// client-callable function accepts a payment status. Today it is reached from
// the admin-only `admin.confirmPayment`; a future gateway must reach it from an
// internalMutation behind a signature-verified webhook.
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { audit, confirmedSeats, sessionsOf } from "../access";
import { fail } from "../errors";
import { notify } from "../notify";
import { cleanPhone, cleanReference, referenceKey, type Operator } from "../model";

export type CollectionAccount = { operator: Operator; number: string; accountName: string };
type Settings = { collectionAccounts: CollectionAccount[] };

export interface PaymentProvider {
  id: "manual_mobile_money";
  /** Who is allowed to say that money arrived. */
  confirmedBy: "admin" | "verified_webhook";
  /** False until the platform has somewhere to receive money. */
  isOpen(settings: Settings): boolean;
  /** Checks what the payer declares. Declaring is not paying. */
  parseDeclaration(
    input: { operator: Operator; reference: string; payerPhone?: string },
    settings: Settings,
  ): { operator: Operator; reference: string; referenceKey: string; payerPhone?: string };
}

export const manualMobileMoney: PaymentProvider = {
  id: "manual_mobile_money",
  confirmedBy: "admin",
  isOpen: (settings) => settings.collectionAccounts.length > 0,
  parseDeclaration(input, settings) {
    if (!settings.collectionAccounts.some((a) => a.operator === input.operator)) {
      fail("invalid_input", "operator");
    }
    const reference = cleanReference(input.reference) ?? fail("invalid_input", "reference");
    const payerPhone = input.payerPhone
      ? (cleanPhone(input.payerPhone) ?? fail("invalid_input", "payerPhone"))
      : undefined;
    return { operator: input.operator, reference, referenceKey: referenceKey(input.operator, reference), payerPhone };
  },
};

/** A receipt that already settled (or was refunded) can never settle again. */
export async function isReferenceUsed(ctx: QueryCtx, key: string, except: Id<"coursePayments">) {
  const same = await ctx.db
    .query("coursePayments")
    .withIndex("referenceKey", (q) => q.eq("referenceKey", key))
    .collect();
  return same.some((p) => p._id !== except && (p.status === "confirmed" || p.status === "refunded"));
}

/** A consultation whose time has passed cannot be delivered: refund instead. */
export async function isTooLate(ctx: QueryCtx, course: Doc<"courses">, now: number) {
  if (course.kind !== "consultation") return false;
  return !(await sessionsOf(ctx, course._id)).some((s) => !s.cancelled && s.startsAt > now);
}

export async function settlePayment(
  ctx: MutationCtx,
  payment: Doc<"coursePayments">,
  decidedBy: Id<"users">,
  receivedAmountXof: number,
) {
  if (payment.status !== "submitted") fail("invalid_state");
  if (receivedAmountXof !== payment.amountXof) fail("amount_mismatch");
  if (payment.referenceKey && (await isReferenceUsed(ctx, payment.referenceKey, payment._id))) {
    fail("duplicate_reference");
  }

  const enrolment = await ctx.db.get(payment.enrolmentId);
  if (!enrolment || enrolment.status !== "awaiting_payment") fail("invalid_state");
  const course = await ctx.db.get(enrolment.courseId);
  const scholar = await ctx.db.get(enrolment.scholarId);
  if (course?.status !== "published" || scholar?.status !== "approved") fail("course_unavailable");

  const now = Date.now();
  if (await isTooLate(ctx, course, now)) fail("course_unavailable");
  if ((await confirmedSeats(ctx, course._id)) >= course.capacity) fail("course_full");

  await ctx.db.patch(payment._id, { status: "confirmed", decidedBy, decidedAt: now });
  await ctx.db.patch(enrolment._id, { status: "confirmed", confirmedAt: now, updatedAt: now });
  await audit(
    ctx,
    decidedBy,
    "payment.confirmed",
    "payment",
    payment._id,
    `${payment.amountXof} XOF, ${payment.operator} ${payment.reference}`,
  );
  await notify(ctx, enrolment.userId, "confirmed", `/live-courses/${course._id}`);
  await notify(ctx, scholar.userId, "booked", "/teach");
}
