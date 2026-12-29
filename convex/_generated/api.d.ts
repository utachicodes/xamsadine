/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as authz from "../authz.js";
import type * as azkar from "../azkar.js";
import type * as classes from "../classes.js";
import type * as config from "../config.js";
import type * as conversations from "../conversations.js";
import type * as crons from "../crons.js";
import type * as daily from "../daily.js";
import type * as dailyScheduler from "../dailyScheduler.js";
import type * as duas from "../duas.js";
import type * as events from "../events.js";
import type * as fixAdminRole from "../fixAdminRole.js";
import type * as gamification from "../gamification.js";
import type * as hadithMatch from "../hadithMatch.js";
import type * as hadithSeed from "../hadithSeed.js";
import type * as hadithVerifications from "../hadithVerifications.js";
import type * as http from "../http.js";
import type * as intentClassifier from "../intentClassifier.js";
import type * as journal from "../journal.js";
import type * as lib_password from "../lib/password.js";
import type * as lib_prayerSchedule from "../lib/prayerSchedule.js";
import type * as lib_ramadan from "../lib/ramadan.js";
import type * as lib_timingSafeEqual from "../lib/timingSafeEqual.js";
import type * as library from "../library.js";
import type * as llm from "../llm.js";
import type * as mcp from "../mcp.js";
import type * as messageReports from "../messageReports.js";
import type * as nisab from "../nisab.js";
import type * as notifications from "../notifications.js";
import type * as outputFilter from "../outputFilter.js";
import type * as periodTracker from "../periodTracker.js";
import type * as posthog from "../posthog.js";
import type * as prayerInline from "../prayerInline.js";
import type * as prayers from "../prayers.js";
import type * as products from "../products.js";
import type * as prompts from "../prompts.js";
import type * as quizScheduler from "../quizScheduler.js";
import type * as quizzes from "../quizzes.js";
import type * as quranProgress from "../quranProgress.js";
import type * as rag from "../rag.js";
import type * as ragInternal from "../ragInternal.js";
import type * as ramadan from "../ramadan.js";
import type * as rateLimiter from "../rateLimiter.js";
import type * as seed from "../seed.js";
import type * as seedDuas from "../seedDuas.js";
import type * as seedIslamic from "../seedIslamic.js";
import type * as sse from "../sse.js";
import type * as stats from "../stats.js";
import type * as subscription from "../subscription.js";
import type * as subscriptionLimits from "../subscriptionLimits.js";
import type * as teaching_access from "../teaching/access.js";
import type * as teaching_admin from "../teaching/admin.js";
import type * as teaching_calls from "../teaching/calls.js";
import type * as teaching_consultations from "../teaching/consultations.js";
import type * as teaching_courses from "../teaching/courses.js";
import type * as teaching_enrolments from "../teaching/enrolments.js";
import type * as teaching_errors from "../teaching/errors.js";
import type * as teaching_livekit from "../teaching/livekit.js";
import type * as teaching_model from "../teaching/model.js";
import type * as teaching_notify from "../teaching/notify.js";
import type * as teaching_payments_provider from "../teaching/payments/provider.js";
import type * as teaching_reports from "../teaching/reports.js";
import type * as teaching_scholars from "../teaching/scholars.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";
import type * as videos from "../videos.js";
import type * as webPush from "../webPush.js";
import type * as whatsapp from "../whatsapp.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  authz: typeof authz;
  azkar: typeof azkar;
  classes: typeof classes;
  config: typeof config;
  conversations: typeof conversations;
  crons: typeof crons;
  daily: typeof daily;
  dailyScheduler: typeof dailyScheduler;
  duas: typeof duas;
  events: typeof events;
  fixAdminRole: typeof fixAdminRole;
  gamification: typeof gamification;
  hadithMatch: typeof hadithMatch;
  hadithSeed: typeof hadithSeed;
  hadithVerifications: typeof hadithVerifications;
  http: typeof http;
  intentClassifier: typeof intentClassifier;
  journal: typeof journal;
  "lib/password": typeof lib_password;
  "lib/prayerSchedule": typeof lib_prayerSchedule;
  "lib/ramadan": typeof lib_ramadan;
  "lib/timingSafeEqual": typeof lib_timingSafeEqual;
  library: typeof library;
  llm: typeof llm;
  mcp: typeof mcp;
  messageReports: typeof messageReports;
  nisab: typeof nisab;
  notifications: typeof notifications;
  outputFilter: typeof outputFilter;
  periodTracker: typeof periodTracker;
  posthog: typeof posthog;
  prayerInline: typeof prayerInline;
  prayers: typeof prayers;
  products: typeof products;
  prompts: typeof prompts;
  quizScheduler: typeof quizScheduler;
  quizzes: typeof quizzes;
  quranProgress: typeof quranProgress;
  rag: typeof rag;
  ragInternal: typeof ragInternal;
  ramadan: typeof ramadan;
  rateLimiter: typeof rateLimiter;
  seed: typeof seed;
  seedDuas: typeof seedDuas;
  seedIslamic: typeof seedIslamic;
  sse: typeof sse;
  stats: typeof stats;
  subscription: typeof subscription;
  subscriptionLimits: typeof subscriptionLimits;
  "teaching/access": typeof teaching_access;
  "teaching/admin": typeof teaching_admin;
  "teaching/calls": typeof teaching_calls;
  "teaching/consultations": typeof teaching_consultations;
  "teaching/courses": typeof teaching_courses;
  "teaching/enrolments": typeof teaching_enrolments;
  "teaching/errors": typeof teaching_errors;
  "teaching/livekit": typeof teaching_livekit;
  "teaching/model": typeof teaching_model;
  "teaching/notify": typeof teaching_notify;
  "teaching/payments/provider": typeof teaching_payments_provider;
  "teaching/reports": typeof teaching_reports;
  "teaching/scholars": typeof teaching_scholars;
  tools: typeof tools;
  users: typeof users;
  videos: typeof videos;
  webPush: typeof webPush;
  whatsapp: typeof whatsapp;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
