import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getCurrentUserOrThrow } from "./authz";
import { isoDayIn, MAX_DAYS, OFFSETS, ramadanFor } from "./lib/ramadan";

const find = (ctx: QueryCtx, userId: Id<"users">, hijriYear: number) =>
  ctx.db
    .query("ramadanProgress")
    .withIndex("user_year", (q) => q.eq("userId", userId).eq("hijriYear", hijriYear))
    .unique();

/** Ramadan now or next. UTC is close enough to tell which year it is. */
const currentYear = () => ramadanFor(isoDayIn(Date.now(), "UTC"))?.hijriYear;

/** Your own progress; null for visitors and before the first entry. */
export const mine = query({
  args: { hijriYear: v.number() },
  handler: async (ctx, { hijriYear }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const row = await find(ctx, userId, hijriYear);
    return row && { fasted: row.fasted, missed: row.missed, juz: row.juz, startOffset: row.startOffset };
  },
});

async function save(
  ctx: MutationCtx,
  hijriYear: number,
  change: (row: Pick<Doc<"ramadanProgress">, "fasted" | "missed" | "juz">) => Partial<Doc<"ramadanProgress">>,
) {
  const user = await getCurrentUserOrThrow(ctx);
  // Last year stays open, so that days can still be corrected.
  const year = currentYear();
  if (year === undefined || (hijriYear !== year && hijriYear !== year - 1)) throw new Error("Unknown Ramadan.");
  const row = await find(ctx, user._id, hijriYear);
  if (row) return ctx.db.patch(row._id, change(row));
  const empty = { fasted: [], missed: [], juz: [] };
  await ctx.db.insert("ramadanProgress", { userId: user._id, hijriYear, startOffset: 0, ...empty, ...change(empty) });
}

const oneToThirty = (n: number) => {
  if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw new Error("Expected a number from 1 to 30.");
};
const withOrWithout = (list: number[], n: number, include: boolean) => {
  const rest = list.filter((x) => x !== n);
  return include ? [...rest, n].sort((a, b) => a - b) : rest;
};

export const setDay = mutation({
  args: {
    hijriYear: v.number(),
    day: v.number(),
    status: v.union(v.literal("fasted"), v.literal("missed"), v.literal("none")),
  },
  handler: async (ctx, { hijriYear, day, status }) => {
    oneToThirty(day);
    await save(ctx, hijriYear, (row) => ({
      fasted: withOrWithout(row.fasted, day, status === "fasted"),
      missed: withOrWithout(row.missed, day, status === "missed"),
    }));
  },
});

export const setJuz = mutation({
  args: { hijriYear: v.number(), juz: v.number(), read: v.boolean() },
  handler: async (ctx, { hijriYear, juz, read }) => {
    oneToThirty(juz);
    await save(ctx, hijriYear, (row) => ({ juz: withOrWithout(row.juz, juz, read) }));
  },
});

export const setStartOffset = mutation({
  args: { hijriYear: v.number(), startOffset: v.number() },
  handler: async (ctx, { hijriYear, startOffset }) => {
    if (!OFFSETS.includes(startOffset)) throw new Error("Unknown first day.");
    await save(ctx, hijriYear, () => ({ startOffset }));
  },
});

export const _startOffset = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const year = currentYear();
    return year === undefined ? 0 : ((await find(ctx, userId, year))?.startOffset ?? 0);
  },
});
