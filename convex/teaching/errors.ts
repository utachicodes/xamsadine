import { ConvexError } from "convex/values";

// Errors travel as codes so the client can show them in the user's language.
export type TeachingErrorCode =
  | "sign_in_required"
  | "forbidden"
  | "not_found"
  | "invalid_input"
  | "not_approved_scholar"
  | "application_exists"
  | "adult_required"
  | "guardian_consent_required"
  | "child_not_allowed"
  | "already_enrolled"
  | "course_full"
  | "course_unavailable"
  | "own_course"
  | "payments_not_open"
  | "invalid_state"
  | "amount_mismatch"
  | "duplicate_reference"
  | "self_review"
  | "no_upcoming_session"
  | "exceeds_balance"
  | "already_reported"
  | "limit_reached"
  | "slot_overlap"
  | "calls_not_configured"
  | "calls_unavailable"
  | "call_not_open"
  | "call_waiting_for_teacher"
  | "call_ended"
  | "call_removed";

export type TeachingErrorData = { code: TeachingErrorCode; field?: string };

export function fail(code: TeachingErrorCode, field?: string): never {
  throw new ConvexError(field ? { code, field } : { code });
}
