"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import { DATE_TITLE_MAX_LENGTH, MAX_SPECIAL_DATES, readDateForm, specialDateInput } from "./date-rules";
import type { FormState } from "./form-state";
import { getMyProfile } from "./profile";
import { addMyDate, deleteMyDate } from "./special-dates";

export async function addDateAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });
  const t = await getTranslations({ locale, namespace: "Dates" });
  const values = Object.fromEntries(["kind", "title", "feast", "day", "month"].map(name => [name, String(data.get(name) ?? "")]));

  const input = specialDateInput.safeParse(readDateForm(data));
  if (!input.success) {
    const wrong = new Set(input.error.issues.map(issue => issue.path[0]));
    return {
      status: "error",
      message: wrong.has("kind") ? t("errorGeneric") : undefined,
      fieldErrors: {
        ...(wrong.has("title") && { title: t("errorTitle", { max: DATE_TITLE_MAX_LENGTH }) }),
        ...(wrong.has("feast") && { feast: t("errorFeast") }),
        ...(wrong.has("when") && { when: t("errorWhen") }),
      },
      values,
    };
  }

  const result = await addMyDate(user.id, input.data);
  if (result === "too-many") return { status: "error", message: t("errorTooMany", { max: MAX_SPECIAL_DATES }), values };
  if (result === "has-name-day") return { status: "error", message: t("errorHasNameDay"), values };
  refresh();
  return { status: "done", message: t("added") };
}

export async function deleteDateAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = z.uuid().safeParse(data.get("id"));
  if (id.success) await deleteMyDate(user.id, id.data);
  redirect({ href: { pathname: "/dates", query: { notice: "deleted" } }, locale });
}
