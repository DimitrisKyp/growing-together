import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { authEmail } from "./auth-emails";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  RESET_PASSWORD_LINK_SECONDS,
  SESSION_REFRESH_SECONDS,
  SESSION_SECONDS,
  VERIFY_EMAIL_LINK_SECONDS,
} from "./auth-rules";
import { sendEmail } from "./email";
import { env } from "./env";
import { rateLimitHook } from "./rate-limit";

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
    disableSignUp: !env.ALLOW_OPEN_SIGN_UP,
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
