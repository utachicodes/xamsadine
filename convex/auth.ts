import { convexAuth } from "@convex-dev/auth/server";
import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";

/** New accounts only: existing shorter passwords keep working. */
const MIN_PASSWORD_LENGTH = 8;

const SESSION_TOTAL_DURATION_MS = 1000 * 60 * 60 * 24 * 7;
const SESSION_INACTIVE_DURATION_MS = 1000 * 60 * 60 * 24 * 7;

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [ConvexCredentials({
    authorize: async (credentials, ctx) => {
      const email = (credentials.email as string ?? "").toLowerCase().trim();
      const name = (credentials.name as string ?? "").trim();
      const password = (credentials.password as string ?? "");
      const image = (credentials.image as string | undefined) ?? undefined;
      const gender = (credentials.gender as "male" | "female" | undefined) ?? undefined;
      const authProvider = (credentials.authProvider as string | undefined) ?? "credentials";

      if (!email || !password) return null;

      // Check if user already exists
      const existingUser = await ctx.runQuery(internal.users.checkEmailExists, { email });

      if (existingUser) {
        // Counted in its own transaction: a wrong password throws below, and a
        // throw rolls back everything written in the same mutation.
        const allowed = await ctx.runMutation(internal.users.takeLoginAttempt, { email });
        if (!allowed) {
          throw new ConvexError("Too many sign-in attempts. Please try again in a few minutes.");
        }

        // Existing user — verify password
        const userId = await ctx.runMutation(internal.users.verifyUserPassword, {
          email,
          password,
        });
        await ctx.runMutation(internal.users.clearLoginAttempts, { email });
        return { userId };
      }

      if (password.length < MIN_PASSWORD_LENGTH) {
        throw new ConvexError(`Please choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      }

      // New user — create account
      const userId = await ctx.runMutation(internal.users.createUser, {
        email,
        name: name || email.split("@")[0],
        image,
        gender,
        password,
        authProvider,
      });

      return { userId };
    },
  })],
  session: {
    totalDurationMs: SESSION_TOTAL_DURATION_MS,
    inactiveDurationMs: SESSION_INACTIVE_DURATION_MS,
  },
});
