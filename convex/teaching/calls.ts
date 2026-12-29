// Who may enter a call, when, and with which rights.
//
// The browser never decides anything: `join` checks the caller, then signs a
// two-minute token for one named room. Access that ends while a call is running
// (refund, suspension, cancellation, removal) is enforced by `enforce`, which
// disconnects whoever is no longer allowed.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import { audit, learnerFirstName, requireUser, sessionsOf, viewer } from "./access";
import { fail } from "./errors";
import {
  createRoom,
  deleteRoom,
  joinToken,
  listParticipants,
  livekitServer,
  muteMicrophone,
  removeParticipant,
} from "./livekit";
import { callWindow } from "./model";

const HOST = "host";

async function roomOf(ctx: QueryCtx, sessionId: Id<"liveSessions">) {
  return await ctx.db
    .query("callRooms")
    .withIndex("sessionId", (q) => q.eq("sessionId", sessionId))
    .unique();
}

/** The session with its course and scholar, or null if no call may take place. */
async function openSession(ctx: QueryCtx, sessionId: Id<"liveSessions">) {
  const session = await ctx.db.get(sessionId);
  if (!session || session.cancelled) return null;
  const course = await ctx.db.get(session.courseId);
  const scholar = await ctx.db.get(session.scholarId);
  if (!course || (course.status !== "published" && course.status !== "archived")) return null;
  if (scholar?.status !== "approved") return null;
  return { session, course, scholar };
}

async function confirmedEnrolments(ctx: QueryCtx, userId: Id<"users">, courseId: Id<"courses">) {
  const mine = await ctx.db
    .query("enrolments")
    .withIndex("userId_courseId", (q) => q.eq("userId", userId).eq("courseId", courseId))
    .collect();
  return mine.filter((e) => e.status === "confirmed");
}

async function requireHost(ctx: QueryCtx, sessionId: Id<"liveSessions">) {
  const user = await requireUser(ctx);
  const open = await openSession(ctx, sessionId);
  if (!open || open.scholar.userId !== user._id) fail("forbidden");
  return { ...open, user };
}

/** What the caller sees before and during a call. Null for everyone else. */
export const lobby = query({
  args: { sessionId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("liveSessions", args.sessionId);
    const user = await viewer(ctx);
    const open = id && user ? await openSession(ctx, id) : null;
    if (!open || !user) return null;
    const { session, course, scholar } = open;
    const isHost = scholar.userId === user._id;
    const mine = isHost ? [] : await confirmedEnrolments(ctx, user._id, course._id);
    if (!isHost && mine.length === 0) return null;

    const room = await roomOf(ctx, session._id);
    const seats = [];
    for (const e of mine) {
      if (room?.removed.includes(e._id)) continue;
      seats.push({ enrolmentId: e._id, name: await learnerFirstName(ctx, e) });
    }
    return {
      sessionId: session._id,
      courseId: course._id,
      scholarId: scholar._id,
      kind: course.kind,
      courseTitle: course.title,
      title: session.title,
      teacherName: scholar.displayName,
      startsAt: session.startsAt,
      ...callWindow(session),
      isHost,
      seats,
      started: !!room?.startedAt && !room.endedAt,
      ended: !!room?.endedAt,
    };
  },
});

export const admit = internalMutation({
  args: {
    sessionId: v.id("liveSessions"),
    enrolmentId: v.optional(v.id("enrolments")),
    // Random values come from the action: a mutation's randomness is seeded.
    roomName: v.string(),
    mediaKey: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await rateLimiter.limit(ctx, "callJoin", { key: user._id, throws: true });
    const open = await openSession(ctx, args.sessionId);
    if (!open) fail("course_unavailable");
    const { session, course, scholar } = open;
    const now = Date.now();
    const { hostOpensAt, opensAt, closesAt } = callWindow(session);
    const room = await roomOf(ctx, session._id);

    if (scholar.userId === user._id) {
      if (now < hostOpensAt || now > closesAt) fail("call_not_open");
      if (!room) {
        await ctx.db.insert("callRooms", {
          sessionId: session._id,
          roomName: args.roomName,
          mediaKey: args.mediaKey,
          removed: [],
        });
      }
      return {
        role: "host" as const,
        identity: HOST,
        name: scholar.displayName,
        roomName: room?.roomName ?? args.roomName,
        mediaKey: room?.mediaKey ?? args.mediaKey,
        camera: true,
        maxParticipants: course.capacity + 1,
      };
    }

    const mine = await confirmedEnrolments(ctx, user._id, course._id);
    const seat = args.enrolmentId ? mine.find((e) => e._id === args.enrolmentId) : mine[0];
    if (!seat) fail("forbidden");
    if (room?.removed.includes(seat._id)) fail("call_removed");
    if (now < opensAt || now > closesAt) fail("call_not_open");
    if (room?.endedAt) fail("call_ended");
    // Learners are never let into a room before the teacher has opened it.
    if (!room?.startedAt) fail("call_waiting_for_teacher");
    return {
      role: "learner" as const,
      // One seat per enrolment: a second device replaces the first.
      identity: seat._id as string,
      name: await learnerFirstName(ctx, seat),
      roomName: room.roomName,
      mediaKey: room.mediaKey,
      // In a class only the teacher is on camera: it protects learners and data plans.
      camera: course.kind === "consultation",
      maxParticipants: course.capacity + 1,
    };
  },
});

export const markStarted = internalMutation({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }) => {
    const { session, user } = await requireHost(ctx, sessionId);
    const room = await roomOf(ctx, sessionId);
    if (!room) fail("not_found");
    if (room.startedAt && !room.endedAt) return;
    await ctx.db.patch(room._id, { startedAt: Date.now(), endedAt: undefined });
    await ctx.scheduler.runAt(callWindow(session).closesAt + 1000, internal.teaching.calls.enforce, { sessionId });
    await audit(ctx, user._id, "call.started", "call", sessionId);
  },
});

function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Ticket = {
  url: string;
  token: string;
  mediaKey: string;
  role: "host" | "learner";
  camera: boolean;
};

export const join = action({
  args: { sessionId: v.id("liveSessions"), enrolmentId: v.optional(v.id("enrolments")) },
  handler: async (ctx, args): Promise<Ticket> => {
    const server = livekitServer() ?? fail("calls_not_configured");
    const seat = await ctx.runMutation(internal.teaching.calls.admit, {
      ...args,
      roomName: randomHex(16),
      mediaKey: randomHex(32),
    });
    if (seat.role === "host") {
      await createRoom(server, seat.roomName, seat.maxParticipants);
      await ctx.runMutation(internal.teaching.calls.markStarted, { sessionId: args.sessionId });
    }
    const token = await joinToken(server, { ...seat, room: seat.roomName });
    return { url: server.url, token, mediaKey: seat.mediaKey, role: seat.role, camera: seat.camera };
  },
});

/** The teacher ends the call for everyone. They can reopen it within the window. */
export const end = mutation({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }) => {
    const { user } = await requireHost(ctx, sessionId);
    const room = await roomOf(ctx, sessionId);
    if (!room?.startedAt || room.endedAt) fail("invalid_state");
    await ctx.db.patch(room._id, { endedAt: Date.now() });
    await sweep(ctx, sessionId);
    await audit(ctx, user._id, "call.ended", "call", sessionId);
  },
});

/** Removed for the rest of this session; the enrolment itself is untouched. */
export const remove = mutation({
  args: { sessionId: v.id("liveSessions"), enrolmentId: v.id("enrolments") },
  handler: async (ctx, { sessionId, enrolmentId }) => {
    const { user, course } = await requireHost(ctx, sessionId);
    await rateLimiter.limit(ctx, "callModerate", { key: user._id, throws: true });
    const room = await roomOf(ctx, sessionId);
    const enrolment = await ctx.db.get(enrolmentId);
    if (!room || enrolment?.courseId !== course._id) fail("not_found");
    if (room.removed.includes(enrolmentId)) return;
    await ctx.db.patch(room._id, { removed: [...room.removed, enrolmentId] });
    await sweep(ctx, sessionId);
    await audit(ctx, user._id, "call.participant_removed", "call", sessionId, enrolmentId);
  },
});

export const moderatedRoom = internalMutation({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }): Promise<string> => {
    const { user } = await requireHost(ctx, sessionId);
    await rateLimiter.limit(ctx, "callModerate", { key: user._id, throws: true });
    return (await roomOf(ctx, sessionId))?.roomName ?? fail("not_found");
  },
});

/** Turns a learner's microphone off. They can turn it back on to speak. */
export const mute = action({
  args: { sessionId: v.id("liveSessions"), enrolmentId: v.id("enrolments") },
  handler: async (ctx, args): Promise<void> => {
    const server = livekitServer() ?? fail("calls_not_configured");
    const room = await ctx.runMutation(internal.teaching.calls.moderatedRoom, { sessionId: args.sessionId });
    await muteMicrophone(server, room, args.enrolmentId);
  },
});

// ── Ending access while a call is running ───────────────────────────────────

/**
 * A disconnected browser still holds a token the media server refreshed for up
 * to ten minutes, so one check is not enough: repeat until it has expired.
 */
const SWEEP_DELAYS_MS = [0, 15_000, 60_000, 5 * 60_000, 11 * 60_000];

async function sweep(ctx: MutationCtx, sessionId: Id<"liveSessions">) {
  for (const delay of SWEEP_DELAYS_MS) {
    await ctx.scheduler.runAfter(delay, internal.teaching.calls.enforce, { sessionId });
  }
}

/** Call after anything that may take away someone's access to a course. */
export async function recheckCalls(ctx: MutationCtx, courseId: Id<"courses">) {
  for (const session of await sessionsOf(ctx, courseId)) {
    const room = await roomOf(ctx, session._id);
    if (room?.startedAt && callWindow(session).closesAt > Date.now()) await sweep(ctx, session._id);
  }
}

export async function recheckScholarCalls(ctx: MutationCtx, scholar: Doc<"scholars">) {
  const recent = Date.now() - 24 * 60 * 60 * 1000;
  const sessions = await ctx.db
    .query("liveSessions")
    .withIndex("scholarId_startsAt", (q) => q.eq("scholarId", scholar._id).gt("startsAt", recent))
    .collect();
  for (const courseId of new Set(sessions.map((s) => s.courseId))) await recheckCalls(ctx, courseId);
}

export const roster = internalQuery({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, { sessionId }) => {
    const room = await roomOf(ctx, sessionId);
    if (!room?.startedAt) return null;
    const open = await openSession(ctx, sessionId);
    const over = !open || !!room.endedAt || Date.now() > callWindow(open.session).closesAt;
    if (over) return { roomName: room.roomName, allowed: null };
    const confirmed = await ctx.db
      .query("enrolments")
      .withIndex("courseId", (q) => q.eq("courseId", open.course._id))
      .collect();
    const allowed = confirmed
      .filter((e) => e.status === "confirmed" && !room.removed.includes(e._id))
      .map((e) => e._id as string);
    return { roomName: room.roomName, allowed: [HOST, ...allowed] };
  },
});

export const enforce = internalAction({
  args: { sessionId: v.id("liveSessions") },
  handler: async (ctx, args): Promise<void> => {
    const server = livekitServer();
    const now = server && (await ctx.runQuery(internal.teaching.calls.roster, args));
    if (!now) return;
    if (!now.allowed) {
      await deleteRoom(server, now.roomName);
      return;
    }
    for (const { identity } of await listParticipants(server, now.roomName)) {
      if (!now.allowed.includes(identity)) await removeParticipant(server, now.roomName, identity);
    }
  },
});
