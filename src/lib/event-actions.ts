"use server";

import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import { dayIn } from "./calendar";
import { EVENT_TITLE_MAX_LENGTH, eventInput, MAX_ACTIVE_EVENTS, MAX_CELEBRANTS, readEventForm } from "./event-rules";
import { createEvent } from "./events";
import type { FormState } from "./form-state";
import { getMyProfile } from "./profile";

export async function createEventAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });
  const t = await getTranslations({ locale, namespace: "EventForm" });

  const input = eventInput(user.id, dayIn(profile.timeZone, new Date())).safeParse(readEventForm(data));
  if (!input.success) {
    const messages: Record<string, string> = {
      title: t("errorTitle", { max: EVENT_TITLE_MAX_LENGTH }),
      occasion: t("errorOccasion"),
      celebrants: t("errorWho", { max: MAX_CELEBRANTS }),
      visibility: t("errorVisibility"),
      day: t("errorDay"),
    };
    const fields = new Set(input.error.issues.map(issue => String(issue.path[0])));
    return { status: "error", fieldErrors: Object.fromEntries([...fields].map(field => [field, messages[field]])) };
  }

  const result = await createEvent(user.id, input.data, profile.timeZone);
  if (result.status === "too-many") return { status: "error", message: t("errorTooMany", { max: MAX_ACTIVE_EVENTS }) };
  if (result.status === "not-friends") return { status: "error", fieldErrors: { celebrants: t("errorNotFriends") } };
  return redirect({ href: `/events/${result.id}`, locale });
}
