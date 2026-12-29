import { RateLimiter, MINUTE, HOUR } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

const DAY = 24 * HOUR;

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Auth
  // Keyed by email; cleared on a successful sign-in.
  loginAttempts: { kind: "token bucket", rate: 10,    period: HOUR,   capacity: 10 },
  // Global (no reliable IP in Convex): sized for a launch-day peak.
  signUp:        { kind: "fixed window", rate: 100,   period: MINUTE },
  // AI council
  councilAsk:    { kind: "token bucket", rate: 20,    period: MINUTE, capacity: 5 },
  // Guest council chat (#79): per-device-key daily cap + global daily budget.
  // The global bucket is the real cost brake (guest keys are rotatable by
  // clearing localStorage; there is no reliable IP in a Convex action).
  guestCouncil:  { kind: "fixed window", rate: 3,   period: DAY },
  guestGlobal:   { kind: "fixed window", rate: 500, period: DAY, shards: 10 },
  chatMessages:  { kind: "token bucket", rate: 60,    period: MINUTE, capacity: 10 },
  llmTokens:     { kind: "token bucket", rate: 40000, period: MINUTE, shards: 10 },
  llmRequests:   { kind: "fixed window", rate: 1000,  period: MINUTE, shards: 10 },
  // Wellness — prevents DB-bloat spam
  periodLog:     { kind: "fixed window", rate: 20,    period: HOUR },
  // Journal — one upsert per day is normal; allow bursts for edits
  journalWrite:  { kind: "token bucket", rate: 30,    period: HOUR,   capacity: 10 },
  // Qadaa mark/unmark actions
  qadaaAction:   { kind: "token bucket", rate: 60,    period: HOUR,   capacity: 20 },
  // External awardXp calls (not internal quiz/daily grants)
  xpAward:       { kind: "fixed window", rate: 50,    period: DAY },
  // Scholar teaching portal, all keyed per user.
  teachingProfile:     { kind: "fixed window", rate: 10,  period: DAY },
  teachingCourseWrite: { kind: "token bucket", rate: 120, period: HOUR, capacity: 40 },
  teachingEnrol:       { kind: "token bucket", rate: 20,  period: HOUR, capacity: 8 },
  teachingPayment:     { kind: "fixed window", rate: 10,  period: HOUR },
  callJoin:            { kind: "token bucket", rate: 60,  period: HOUR, capacity: 20 },
  callModerate:        { kind: "token bucket", rate: 300, period: HOUR, capacity: 60 },
  teachingReport:      { kind: "fixed window", rate: 10,  period: DAY },
});
