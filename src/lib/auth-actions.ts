"use server";

// The forms' Server Actions. Anyone can call these with any data, not only through our forms,
// so each one checks its input again and decides on its own what to reveal.
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { redirect as redirectToAddress } from "next/navigation";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { invitationPath, readInvitationToken, readLocale } from "./action-helpers";
import { auth } from "./auth";
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./auth-rules";
import { env } from "./env";
import type { FormState } from "./form-state";
import { findInvitation } from "./invitations";

// Rate limits are in a Better Auth hook (rate-limit.ts), which also covers requests that skip these actions.

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const name = z.string().trim().min(1).max(NAME_MAX_LENGTH);

const signUpInput = z.object({ name, email, password });
// Signing in doesn't check the length: an account made under older rules must still get in.
const signInInput = z.object({ email, password: z.string().min(1).max(PASSWORD_MAX_LENGTH) });
const forgotInput = z.object({ email });
const resetInput = z.object({ password, token: z.string().min(1) });

type Translate = Awaited<ReturnType<typeof getTranslations<"Auth">>>;

// Typed values to show again. Passwords and tokens stay out.
function keepValues(data: FormData, names: string[]) {
  return Object.fromEntries(names.map(key => [key, String(data.get(key) ?? "")]));
}

function fieldErrors(error: z.ZodError, t: Translate): Record<string, string> {
  const messages: Record<string, string> = {
    name: t("errorName", { max: NAME_MAX_LENGTH }),
    email: t("errorEmail"),
    password: t("errorPasswordLength", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH }),
  };
  return Object.fromEntries(error.issues.map(issue => String(issue.path[0])).map(key => [key, messages[key] ?? t("errorGeneric")]));
}

// Such as 42P01 (a table is missing: run the migrations), 28P01 (wrong password) or ECONNREFUSED.
function databaseErrorCode(error: unknown): string {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  return typeof cause?.code === "string" ? cause.code : "no code";
}

// Turns Better Auth's error codes into our texts. Anything unexpected becomes a general message: the
// details stay in the server log, where they can't tell a visitor which addresses have accounts.
function apiErrorMessage(error: unknown, t: Translate): string {
  if (!(error instanceof APIError)) {
    // Only the name and code: the message of a failed query contains what the visitor typed.
    console.error("Auth action failed", error instanceof Error ? error.name : typeof error, databaseErrorCode(error));
    return t("errorGeneric");
  }
  if (error.statusCode === 429) {
    const seconds = Number((error.body as { retryAfter?: number } | undefined)?.retryAfter ?? 60);
    return t("errorTooMany", { minutes: Math.ceil(seconds / 60) });
  }

  switch ((error.body as { code?: string } | undefined)?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return t("errorWrongCredentials");
    case "EMAIL_NOT_VERIFIED":
      return t("errorNotVerified");
    case "EMAIL_PASSWORD_SIGN_UP_DISABLED":
      return t("errorSignUpClosed");
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return t("errorPasswordLength", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH });
    case "INVALID_TOKEN":
    case "TOKEN_EXPIRED":
      return t("resetInvalid");
    default:
      console.error("Auth action failed", error.statusCode, (error.body as { code?: string } | undefined)?.code);
      return t("errorGeneric");
  }
}

export async function signUp(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const t = await getTranslations({ locale, namespace: "Auth" });
  const values = keepValues(data, ["name", "email"]);

  const input = signUpInput.safeParse(Object.fromEntries(data));
  if (!input.success) return { status: "error", fieldErrors: fieldErrors(input.error, t), values };

  // Says it clearly to somebody without an invitation. The real guard is in auth.ts, for requests that skip this form;
  // it answers "check your inbox" to everyone, so it can't be used to find out who was invited.
  const token = readInvitationToken(data);
  const invitation = token ? await findInvitation(token) : null;
  if (!env.ALLOW_OPEN_SIGN_UP && invitation?.email !== input.data.email) {
    return { status: "error", message: t("errorSignUpClosed"), values };
  }

  try {
    // If the address already has an account, Better Auth answers exactly as for a new one and sends nothing,
    // so this form can't be used to find out who is registered.
    await auth.api.signUpEmail({
      // With an invitation, the link in the email leads back to it.
      body: { ...input.data, callbackURL: token ? invitationPath(locale, token) : `/${locale}/verify-email` },
      headers: await headers(),
    });
  } catch (error) {
    return { status: "error", message: apiErrorMessage(error, t), values };
  }
  return { status: "done", message: t("signUpDone") };
}

export async function signIn(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const t = await getTranslations({ locale, namespace: "Auth" });
  const values = keepValues(data, ["email"]);

  const input = signInInput.safeParse(Object.fromEntries(data));
  const token = readInvitationToken(data);
  // One message for every failure, so it never says which part was wrong.
  if (!input.success) return { status: "error", message: t("errorWrongCredentials"), values };

  try {
    await auth.api.signInEmail({
      // callbackURL: where the fresh verification link leads, if the email isn't confirmed yet.
      body: { ...input.data, rememberMe: true, callbackURL: token ? invitationPath(locale, token) : `/${locale}/verify-email` },
      headers: await headers(),
    });
  } catch (error) {
    return { status: "error", message: apiErrorMessage(error, t), values };
  }
  // Outside the try: redirect() works by throwing, and the catch above would swallow it.
  return redirect({ href: token ? { pathname: "/invitation", query: { token } } : "/", locale });
}

// Sends the browser to Google. Better Auth also sets a short-lived cookie, and accepts Google's answer only in the
// browser that has it, so nobody can finish their own sign-in in somebody else's browser.
export async function signInWithGoogle(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const t = await getTranslations({ locale, namespace: "Auth" });

  const token = readInvitationToken(data);
  let url: string | undefined;
  try {
    ({ url } = await auth.api.signInSocial({
      body: {
        provider: "google",
        callbackURL: token ? invitationPath(locale, token) : `/${locale}`,
        errorCallbackURL: `/${locale}/sign-in`,
      },
      headers: await headers(),
    }));
  } catch (error) {
    return { status: "error", message: apiErrorMessage(error, t) };
  }
  if (!url) return { status: "error", message: t("errorGeneric") };
  redirectToAddress(url);
}

export async function requestPasswordReset(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const t = await getTranslations({ locale, namespace: "Auth" });
  const values = keepValues(data, ["email"]);

  const input = forgotInput.safeParse(Object.fromEntries(data));
  if (!input.success) return { status: "error", fieldErrors: fieldErrors(input.error, t), values };

  try {
    await auth.api.requestPasswordReset({
      body: { email: input.data.email, redirectTo: `/${locale}/reset-password` },
      headers: await headers(),
    });
  } catch (error) {
    return { status: "error", message: apiErrorMessage(error, t), values };
  }
  // The same answer whether or not the address has an account.
  return { status: "done", message: t("forgotDone") };
}

export async function resetPassword(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const t = await getTranslations({ locale, namespace: "Auth" });

  const input = resetInput.safeParse(Object.fromEntries(data));
  if (!input.success) return { status: "error", fieldErrors: fieldErrors(input.error, t) };

  try {
    await auth.api.resetPassword({
      body: { newPassword: input.data.password, token: input.data.token },
      headers: await headers(),
    });
  } catch (error) {
    return { status: "error", message: apiErrorMessage(error, t) };
  }
  return { status: "done", message: t("resetDone") };
}

export async function signOut(data: FormData): Promise<void> {
  const locale = readLocale(data);
  // Deletes the session row, not just the cookie: a copied cookie stops working too.
  await auth.api.signOut({ headers: await headers() });
  redirect({ href: "/", locale });
}
