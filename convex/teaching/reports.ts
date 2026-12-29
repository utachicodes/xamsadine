import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { rateLimiter } from "../rateLimiter";
import { requireUser } from "./access";
import { fail } from "./errors";
import { cleanText, REPORT_REASONS } from "./model";

/** Tell the admins about a course or a scholar. Never shown to the person reported. */
export const file = mutation({
  args: {
    targetType: v.union(v.literal("course"), v.literal("scholar")),
    targetId: v.string(),
    reason: v.union(...REPORT_REASONS.map((r) => v.literal(r))),
    details: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await rateLimiter.limit(ctx, "teachingReport", { key: user._id, throws: true });

    const table = args.targetType === "course" ? "courses" : "scholars";
    const targetId = ctx.db.normalizeId(table, args.targetId);
    if (!targetId || !(await ctx.db.get(targetId))) fail("not_found");
    const details = cleanText(args.details, 5, 2000) ?? fail("invalid_input", "details");

    const earlier = await ctx.db
      .query("teachingReports")
      .withIndex("reporter_target", (q) => q.eq("reporterUserId", user._id).eq("targetId", targetId))
      .collect();
    if (earlier.some((r) => r.status === "open")) fail("already_reported");

    await ctx.db.insert("teachingReports", {
      reporterUserId: user._id,
      targetType: args.targetType,
      targetId,
      reason: args.reason,
      details,
      status: "open",
      createdAt: Date.now(),
    });
  },
});
