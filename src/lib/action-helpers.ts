import "server-only";
import { hasLocale } from "next-intl";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getCurrentUser } from "./session";

export function readLocale(data: FormData): Locale {
  const locale = data.get("locale");
  return typeof locale === "string" && hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
}

// Pages check this too, but a Server Action is a public endpoint of its own.
export async function requireUser(locale: Locale) {
  const user = await getCurrentUser();
  return user ?? redirect({ href: "/sign-in", locale });
}

// The token from an invitation link, if the form has one that looks right.
export function readInvitationToken(data: FormData): string | null {
  const token = data.get("invitation");
  return typeof token === "string" && /^[\w-]{43}$/.test(token) ? token : null;
}

export const invitationPath = (locale: Locale, token: string) => `/${locale}/invitation?token=${token}`;
