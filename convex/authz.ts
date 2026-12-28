import type {
  Auth,
  FunctionReference,
  FunctionReturnType,
  OptionalRestArgs,
} from "convex/server";
import type { Doc } from "./_generated/dataModel";
import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";

export type Role = "user" | "moderator" | "admin" | "system";

/** The slice of a Convex context these helpers need: auth to resolve the
 * signed-in user, and runQuery to load their record. Every Convex context
 * (action, query, mutation) satisfies it. */
export type AuthzCtx = {
  auth: Auth;
  runQuery: <Q extends FunctionReference<"query", "public" | "internal">>(
    query: Q,
    ...args: OptionalRestArgs<Q>
  ) => Promise<FunctionReturnType<Q>>;
};

export async function getCurrentUserOrThrow(ctx: AuthzCtx): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Please sign in to continue.");
  const user = await ctx.runQuery(internal.users.getUserByIdInternal, { userId });
  if (!user) throw new ConvexError("Please sign in to continue.");
  return user as Doc<"users">;
}

export async function getCurrentUser(ctx: AuthzCtx): Promise<Doc<"users"> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  const user = await ctx.runQuery(internal.users.getUserByIdInternal, { userId });
  return user as Doc<"users"> | null;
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
