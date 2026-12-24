import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { authEmail } from "./auth-emails";
import {
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  RESET_PASSWORD_LINK_SECONDS,
  SESSION_REFRESH_SECONDS,
  SESSION_SECONDS,
  VERIFY_EMAIL_LINK_SECONDS,
} from "./auth-rules";
import { sendEmail } from "./email";
import { env } from "./env";
import { isInvited } from "./invitations";
import { rateLimitHook } from "./rate-limit";

// Also decides whether the pages show the Google button.
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

const openSignUp = env.ALLOW_OPEN_SIGN_UP;

export const auth = betterAuth({
  appName: "Growing Together",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  // usePlural: our tables are "users", "sessions"... ("user" is a reserved word in Postgres anyway).
  // transaction: a password reset and signing out everywhere else happen together, or not at all.
  database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true, transaction: true }),

  // The cookie's defaults are what we want, and tests/session-security.test.ts checks them: HttpOnly (scripts can't
  // read it), Secure on https, and SameSite=Lax (other sites can't send it with a POST).
  session: { expiresIn: SESSION_SECONDS, updateAge: SESSION_REFRESH_SECONDS },

  emailAndPassword: {
    enabled: true,
    // No session until the email is confirmed, so nobody can sign up with someone else's address.
    requireEmailVerification: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_LINK_SECONDS,
    // Whoever reset the password should be the only one signed in afterwards: if it was reset because
    // someone else got in, that someone is thrown out.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => sendEmail({ to: user.email, ...authEmail("reset", url) }),
  },

  socialProviders: googleEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID as string,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          // A Google account can have an address that Google never confirmed.
          requireEmailVerification: true,
          // We use only the redirect to Google and back.
          disableIdTokenSignIn: true,
          // Lets people who share a computer choose their account.
          prompt: "select_account",
          mapProfileToUser: profile => ({ name: (profile.name || profile.email.split("@")[0]).slice(0, NAME_MAX_LENGTH) }),
        },
      }
    : {},

  // If the email already has an account, Google opens that same account, but only when the address is confirmed both
  // by Google and here. Otherwise, someone could sign up with another person's address and wait for them to join it.
  // That is Better Auth's default as long as google is not in trustedProviders; tests/google-sign-in.test.ts checks it.
  account: { updateAccountOnSignIn: false },

  databaseHooks: {
    user: {
      create: {
        // The app is invite-only: every new account passes here, whether it comes from a form, a direct request or
        // Google. For a password, Better Auth answers a 403 like a normal sign-up, so nobody learns who was invited.
        // For Google, the code ends up in the address of the sign-in page.
        before: async user => {
          if (openSignUp || (await isInvited(user.email))) return;
          throw new APIError("FORBIDDEN", { code: "signup_disabled" });
        },
      },
    },
    // We only need to know who somebody is. Google's tokens would be secrets to protect for no benefit.
    account: {
      create: {
        before: async account => ({ data: { ...account, accessToken: null, refreshToken: null, idToken: null } }),
      },
    },
  },

  // Where Google's answer leads when it can't be matched to an attempt, such as one that took too long.
  onAPIError: { errorURL: `${env.BETTER_AUTH_URL}/sign-in` },

  emailVerification: {
    sendOnSignUp: true,
    // Signing in unverified sends a fresh link, so a lost or expired email is never a dead end.
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: VERIFY_EMAIL_LINK_SECONDS,
    sendVerificationEmail: async ({ user, url }) => sendEmail({ to: user.email, ...authEmail("verify", url) }),
  },

  // Better Auth's own limiter also runs, but counts in memory and only for requests to /api/auth.
  hooks: { before: rateLimitHook(db, env.BETTER_AUTH_SECRET) },

  advanced: {
    // Refuses requests and links from other sites (CSRF). It is on by default, except that Better Auth turns it
    // off when a variable named TEST is set; this keeps it on everywhere.
    disableOriginCheck: false,
    database: { generateId: "uuid" },
    // Emails are sent after the response. Waiting for them would make "forgot password" slower for addresses
    // that have an account, and the difference would tell anyone who is registered. after() keeps the
    // serverless function alive until the email is sent.
    backgroundTasks: { handler: promise => after(promise) },
  },

  // Better Auth logs some events (such as sign-up attempts) with the email address at "info".
  logger: { level: "warn" },
  telemetry: { enabled: false },

  // Lets Server Actions set the session cookie. It must stay the last plugin.
  plugins: [nextCookies()],
});
