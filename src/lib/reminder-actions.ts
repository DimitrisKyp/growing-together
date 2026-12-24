"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { readLocale, requireUser } from "./action-helpers";
import type { FormState } from "./form-state";
import { saveReminderPreferences } from "./reminder-preferences";
import { preferencesInput, readPreferencesForm } from "./reminder-rules";

export async function savePreferencesAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "Reminders" });

  const form = readPreferencesForm(data);
  const input = preferencesInput.safeParse(form);
  if (!input.success) {
    const daysAreWrong = input.error.issues.some(issue => issue.path[0] === "daysBefore");
    return {
      status: "error",
      message: daysAreWrong ? undefined : t("errorGeneric"),
      fieldErrors: daysAreWrong ? { daysBefore: t("errorDays") } : undefined,
      values: {
        daysBefore: form.daysBefore.join(),
        channel: String(form.channel),
        paused: form.paused ? "on" : "",
        mutedFriends: form.mutedFriends.join(),
      },
    };
  }
  await saveReminderPreferences(user.id, input.data);
  refresh();
  return { status: "done", message: input.data.paused ? t("savedPaused") : t("saved") };
}
