// Pure rules for the scholar teaching portal. No database access here so the
// server and the React app can share constants and the tests can hit edge cases
// directly. Design notes: docs/scholar-teaching-portal.md

export const SUBJECTS = [
  "quran",
  "tajwid",
  "arabic",
  "fiqh",
  "hadith",
  "tawhid",
  "sira",
  "other",
] as const;
export type Subject = (typeof SUBJECTS)[number];

export const TEACHING_LANGUAGES = ["wolof", "french", "arabic", "pulaar", "serer", "mandinka", "english"] as const;
export type TeachingLanguage = (typeof TEACHING_LANGUAGES)[number];

export const OPERATORS = ["wave", "orange_money", "other"] as const;
export type Operator = (typeof OPERATORS)[number];

export const REPORT_REASONS = ["child_safety", "conduct", "content", "fraud", "payment_problem", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MAX_PRICE_XOF = 500_000;
export const MAX_CAPACITY = 500;
export const MAX_FEE_BPS = 3_000; // 30 %
export const MAX_SESSIONS_PER_COURSE = 60;
export const MAX_COURSES_PER_SCHOLAR = 30;
export const CHILD_MIN_AGE = 3;
export const CHILD_MAX_AGE = 18;
/** How long an unpaid enrolment keeps a seat. */
export const SEAT_HOLD_MS = 48 * 60 * 60 * 1000;
/** A consultation slot is scarce, so an unpaid booking frees it sooner. */
export const CONSULTATION_HOLD_MS = 2 * 60 * 60 * 1000;
/** Seat hold once the learner has declared a payment: until an admin decides. */
export const HOLD_UNTIL_DECIDED = Number.MAX_SAFE_INTEGER;

export type CourseKind = "course" | "consultation";

export const seatHoldMs = (kind: CourseKind) => (kind === "consultation" ? CONSULTATION_HOLD_MS : SEAT_HOLD_MS);

export const MAX_OPEN_SLOTS = 60;
export const MAX_SLOTS_AT_ONCE = 12;
export const MAX_SESSION_MINUTES = 240;

const MINUTE_MS = 60_000;
/** An admin checks each payment by hand, so paid slots close well ahead. */
const PAID_BOOKING_LEAD_MS = 12 * 60 * MINUTE_MS;
const FREE_BOOKING_LEAD_MS = 15 * MINUTE_MS;

/** The last moment a session can still be sold. */
export function bookableUntil(kind: CourseKind, priceXof: number, startsAt: number): number {
  if (kind === "course") return startsAt;
  return startsAt - (priceXof > 0 ? PAID_BOOKING_LEAD_MS : FREE_BOOKING_LEAD_MS);
}

/** When a call can be entered. The teacher gets in first to prepare. */
export function callWindow(session: { startsAt: number; durationMinutes: number }) {
  return {
    hostOpensAt: session.startsAt - 30 * MINUTE_MS,
    opensAt: session.startsAt - 10 * MINUTE_MS,
    closesAt: session.startsAt + (session.durationMinutes + 30) * MINUTE_MS,
  };
}

export function isWholeNumberBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** XOF has no minor unit. The fee is rounded down, in the scholar's favour. */
export function splitFee(priceXof: number, feeBps: number) {
  const platformFeeXof = Math.floor((priceXof * feeBps) / 10_000);
  return { platformFeeXof, scholarNetXof: priceXof - platformFeeXof };
}

/** Returns the trimmed text, or null when its length is out of bounds. */
export function cleanText(value: string, min: number, max: number): string | null {
  const text = value.trim();
  return text.length >= min && text.length <= max ? text : null;
}

/** Digits with an optional leading +; spaces, dots and dashes are ignored. */
export function cleanPhone(value: string): string | null {
  const phone = value.replace(/[\s.-]/g, "");
  return /^\+?\d{7,15}$/.test(phone) ? phone : null;
}

/** Mobile money transaction id as typed by the payer, normalised for matching. */
export function cleanReference(value: string): string | null {
  const ref = value.replace(/\s/g, "").toUpperCase();
  return /^[A-Z0-9._-]{4,40}$/.test(ref) ? ref : null;
}

/** Punctuation is ignored so "MP-12.34" and "MP1234" count as the same receipt. */
export function referenceKey(operator: string, reference: string): string {
  return `${operator}:${reference.replace(/[._-]/g, "")}`;
}

export function ageFromBirthYear(birthYear: number, now: number): number {
  return new Date(now).getUTCFullYear() - birthYear;
}
