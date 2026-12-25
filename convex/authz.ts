import type { Auth } from "convex/server";
import { ConvexError } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

export type Role = "user" | "moderator" | "admin" | "system";

/**
 * The slice of a Convex context these helpers need: auth to resolve the
 * signed-in user, and a database reader to load their record. Query, mutation,
 * action, and HTTP-action contexts all satisfy it.
 */
export type AuthzCtx = {
  auth: Auth;
  db: DatabaseReader;
};

export async function getCurrentUserOrThrow(ctx: AuthzCtx): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Please sign in to continue.");
  const user = await ctx.db.get(userId);
  if (!user) throw new ConvexError("Please sign in to continue.");
  return user;
}

export async function getCurrentUser(ctx: AuthzCtx): Promise<Doc<"users"> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  return ctx.db.get(userId);
}

export function hasRole(user: Doc<"users">, roles: Role[]): boolean {
  return roles.includes((user.role ?? "user") as Role);
}

export async function requireRole(ctx: AuthzCtx, roles: Role[]): Promise<Doc<"users">> {
  const user = await getCurrentUserOrThrow(ctx);
  if (!hasRole(user, roles)) {
    throw new ConvexError("You don't have permission to do that.");
  }
  return user;
}

export async function requireAdmin(ctx: AuthzCtx): Promise<Doc<"users">> {
  return requireRole(ctx, ["admin", "system"]);
}

export async function requireStaff(ctx: AuthzCtx): Promise<Doc<"users">> {
  return requireRole(ctx, ["admin", "system", "moderator"]);
}
