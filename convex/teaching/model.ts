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

/** External meeting services a session link may point to (subdomains included). */
export const MEETING_HOSTS = [
  "meet.google.com",
  "zoom.us",
  "meet.jit.si",
  "teams.microsoft.com",
  "teams.live.com",
] as const;

export const MAX_PRICE_XOF = 500_000;
export const MAX_CAPACITY = 500;
export const MAX_FEE_BPS = 3_000; // 30 %
export const MAX_SESSIONS_PER_COURSE = 60;
export const MAX_COURSES_PER_SCHOLAR = 30;
export const CHILD_MIN_AGE = 3;
export const CHILD_MAX_AGE = 18;
/** How long an unpaid enrolment keeps a seat. */
export const SEAT_HOLD_MS = 48 * 60 * 60 * 1000;
/** Seat hold once the learner has declared a payment: until an admin decides. */
export const HOLD_UNTIL_DECIDED = Number.MAX_SAFE_INTEGER;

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

/** Accepts only https links on a known meeting service, with no embedded login. */
export function cleanMeetingUrl(value: string): string | null {
  const raw = value.trim();
  if (raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const allowed = MEETING_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  return allowed ? url.toString() : null;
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
