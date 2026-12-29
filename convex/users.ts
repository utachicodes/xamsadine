import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getCurrentUserOrThrow, getCurrentUser } from "./authz";
import { rateLimiter } from "./rateLimiter";
import { hashPassword, verifyPassword } from "./lib/password";

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      _creationTime: user._creationTime,
      name: user.name,
      fullName: user.fullName,
      email: user.email,
      image: user.image,
      avatarUrl: user.avatarUrl,
      role: user.role,
      gender: user.gender,
      onboardingCompleted: user.onboardingCompleted,
      subscriptionTier: user.subscriptionTier,
      abuseWarnings: user.abuseWarnings,
    };
  },
});

export const getUserById = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    await getCurrentUserOrThrow(ctx);
    const user = await ctx.db.get(args.userId);
    if (!user) return null;
    return {
      _id: user._id,
      fullName: user.fullName,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
    };
  },
});

export const getUserByIdInternal = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) return null;
    return user;
  },
});

export const updateProfile = mutation({
  args: {
    fullName: v.optional(v.string()),
    name: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    gender: v.optional(v.union(v.literal("male"), v.literal("female"))),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUserOrThrow(ctx);
    const patch: Record<string, unknown> = {};
    if (args.fullName !== undefined) patch.fullName = args.fullName;
    if (args.name !== undefined) patch.name = args.name;
    if (args.avatarUrl !== undefined) patch.avatarUrl = args.avatarUrl;
    if (args.gender !== undefined) patch.gender = args.gender;
    await ctx.db.patch(user._id, patch);
  },
});

export const updateGender = mutation({
  args: {
    gender: v.union(v.literal("male"), v.literal("female")),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUserOrThrow(ctx);
    await ctx.db.patch(user._id, { gender: args.gender });
  },
});

export const setOnboardingCompleted = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUserOrThrow(ctx);
    await ctx.db.patch(user._id, { onboardingCompleted: true });
  },
});

export const setRole = mutation({
  args: {
    userId: v.id("users"),
    role: v.union(v.literal("user"), v.literal("moderator"), v.literal("admin"), v.literal("system")),
  },
  handler: async (ctx, args) => {
    const caller = await getCurrentUserOrThrow(ctx);
    const isAdmin = caller.role === "admin" || caller.role === "system";
    if (!isAdmin) {
      throw new ConvexError("Only admins can change roles.");
    }
    const target = await ctx.db.get(args.userId);
    if (!target) throw new ConvexError("User not found.");
    if ((target.role === "system") && caller.role !== "system") {
      throw new ConvexError("Only system accounts can modify another system account.");
    }
    await ctx.db.patch(args.userId, { role: args.role });
  },
});

// Internal-only: exposes account existence, so it must never be callable
// directly by clients (email enumeration).
export const checkEmailExists = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.toLowerCase().trim();
    if (!email) return false;
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();
    return user !== null;
  },
});

// Internal-only: account creation happens exclusively inside the credentials
// provider, so clients must never be able to invoke this directly.
export const createUser = internalMutation({
  args: {
    email: v.string(),
    name: v.string(),
    image: v.optional(v.string()),
    gender: v.optional(v.union(v.literal("male"), v.literal("female"))),
    password: v.optional(v.string()),
    authProvider: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", args.email))
      .first();
    // Never hand back an existing account: the caller has not proved the password.
    if (existing) throw new ConvexError("Invalid email or password.");

    await rateLimiter.limit(ctx, "signUp", { throws: true });

    let passwordHash: string | undefined;
    let passwordSalt: string | undefined;

    if (args.password) {
      const { hash, salt } = await hashPassword(args.password);
      passwordHash = hash;
      passwordSalt = salt;
    }

    const userId = await ctx.db.insert("users", {
      email: args.email,
      name: args.name,
      fullName: args.name,
      image: args.image,
      role: "user",
      subscriptionTier: "free",
      isAnonymous: false,
      gender: args.gender,
      onboardingCompleted: false,
      passwordHash,
      passwordSalt,
      authProvider: args.authProvider ?? "credentials",
    });
    return userId;
  },
});

/** Counts one sign-in attempt. False once this email has used its allowance. */
export const takeLoginAttempt = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }): Promise<boolean> =>
    (await rateLimiter.limit(ctx, "loginAttempts", { key: email })).ok,
});

export const clearLoginAttempts = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    await rateLimiter.reset(ctx, "loginAttempts", { key: email });
  },
});

// Internal-only: verifies credentials, so it must never be callable directly
// by clients (would enable brute-force attacks against any account).
export const verifyUserPassword = internalMutation({
  args: {
    email: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.toLowerCase().trim();
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();

    if (!user) {
      throw new ConvexError("Invalid email or password.");
    }

    // Support both hashed and legacy plaintext passwords
    if (user.passwordHash && user.passwordSalt) {
      const valid = await verifyPassword(args.password, user.passwordHash, user.passwordSalt);
      if (!valid) {
        throw new ConvexError("Invalid email or password.");
      }
    } else if (user.plainPassword) {
      // Legacy plaintext comparison — migrate on next login
      if (user.plainPassword !== args.password) {
        throw new ConvexError("Invalid email or password.");
      }
      // Migrate: hash the plaintext password and store properly
      const { hash, salt } = await hashPassword(args.password);
      await ctx.db.patch(user._id, {
        passwordHash: hash,
        passwordSalt: salt,
        plainPassword: undefined,
      });
    } else {
      throw new ConvexError("Invalid email or password.");
    }

    return user._id;
  },
});
