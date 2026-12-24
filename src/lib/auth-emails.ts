import { createTranslator, hasLocale } from "next-intl";
import el from "../../messages/el.json";
import en from "../../messages/en.json";
import { routing, type Locale } from "@/i18n/routing";

export const MESSAGES = { en, el } satisfies Record<Locale, unknown>;

// Better Auth's links end in ?callbackURL=/el/..., the page the person came from, so that page's language is
// the email's language. A link we can't read falls back to the default language.
export function localeOfLink(link: string): Locale {
  try {
    const callback = new URL(link).searchParams.get("callbackURL") ?? "";
    const first = callback.split("/")[1];
    return hasLocale(routing.locales, first) ? first : routing.defaultLocale;
  } catch {
    return routing.defaultLocale;
  }
}

// The name in an invitation is typed by a user and sent to a stranger from our domain. Mail apps turn "prize.com" into
// a link, so everything that could make one is taken apart.
export function harmlessName(name: string): string {
  return name
    .replace(/[\p{C}/\\:@]+/gu, " ")
    .replace(/\.(?=\S)/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

export function invitationEmail(locale: Locale, inviterName: string, link: string) {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "Email" });
  const name = harmlessName(inviterName);
  return { subject: t("inviteSubject", { name }), text: t("inviteText", { name, link }) };
}

export function authEmail(kind: "verify" | "reset", link: string) {
  const locale = localeOfLink(link);
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "Email" });

  return kind === "verify"
    ? { subject: t("verifySubject"), text: t("verifyText", { link }) }
    : { subject: t("resetSubject"), text: t("resetText", { link }) };
}
