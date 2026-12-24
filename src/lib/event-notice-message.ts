import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { MESSAGES } from "./auth-emails";
import type { NoticeKind } from "./event-rules";
import type { Message } from "./notify";

// Never says which event it is. The person it is a secret from may be sitting next to this phone; the app itself has
// the details.
export function eventNoticeMessage(locale: Locale, kind: NoticeKind, eventId: string, siteUrl: string): Message {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "EventNoticeMessage" });
  const event = `/${locale}/events/${eventId}`;
  const path = {
    cancelled: `/${locale}`,
    overdue: `${event}/manage`,
    made_admin: event,
    postponed: event,
    completed: event,
    revealed: event,
  }[kind];
  const title = t(`title.${kind}`);
  const body = t(kind === "revealed" ? "bodyRevealed" : "body");
  return { push: { title, body, path }, email: { subject: title, text: t("email", { title, body, link: new URL(path, siteUrl).href }) } };
}
