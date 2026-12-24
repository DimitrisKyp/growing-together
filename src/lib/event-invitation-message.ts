import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { harmlessName, MESSAGES } from "./auth-emails";

// The same for every event, secret or not. The person it is a secret from may be sitting next to this phone, and a
// message that is vague only for secret events would give them away.
export function eventInvitationMessage(locale: Locale, inviterName: string, invitationId: string, siteUrl: string) {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "EventInvitationMessage" });
  const name = harmlessName(inviterName);
  const path = `/${locale}/events/invitations/${invitationId}`;
  const title = t("title", { name });
  return {
    push: { title, body: t("body"), path },
    email: { subject: title, text: t("email", { name, link: new URL(path, siteUrl).href }) },
  };
}
