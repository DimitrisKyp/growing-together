"use server";

import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import type { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { NAME_MAX_LENGTH } from "./auth-rules";
import type { FormState } from "./form-state";
import { onboardingInput, profileInput, readProfileForm } from "./profile-rules";
import { saveProfile } from "./profile";
import { getCurrentUser } from "./session";

function readLocale(data: FormData): Locale {
  const locale = data.get("locale");
  return typeof locale === "string" && hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
}

// The page checks this too, but an action is a public endpoint of its own.
async function requireUser(locale: Locale) {
  const user = await getCurrentUser();
  return user ?? redirect({ href: "/sign-in", locale });
}

async function invalid(error: z.ZodError, data: FormData, locale: Locale): Promise<FormState> {
  const t = await getTranslations({ locale, namespace: "Profile" });
  const messages: Record<string, string> = { name: t("errorName", { max: NAME_MAX_LENGTH }), birthday: t("errorBirthday") };
  const fields = [...new Set(error.issues.map(issue => String(issue.path[0])))].filter(field => Object.hasOwn(messages, field));
  return {
    status: "error",
    // Other fields are choices from a list, so a wrong value can't come from our form.
    message: fields.length === 0 ? t("errorGeneric") : undefined,
    fieldErrors: Object.fromEntries(fields.map(field => [field, messages[field]])),
    values: Object.fromEntries([...data].filter((entry): entry is [string, string] => typeof entry[1] === "string")),
  };
}

export async function finishOnboarding(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const input = onboardingInput.safeParse(readProfileForm(data));
  if (!input.success) return invalid(input.error, data, locale);

  const { name, birthday, roastLevel } = input.data;
  await saveProfile(user.id, name, {
    birthDay: birthday.day,
    birthMonth: birthday.month,
    birthYear: birthday.year,
    roastLevel,
    language: locale,
  });
  return redirect({ href: "/", locale });
}

export async function updateProfile(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const input = profileInput.safeParse(readProfileForm(data));
  if (!input.success) return invalid(input.error, data, locale);

  const { name, birthday, ...rest } = input.data;
  await saveProfile(user.id, name, { birthDay: birthday.day, birthMonth: birthday.month, birthYear: birthday.year, ...rest });
  // Draws the page again, so the header shows a new name.
  refresh();
  const t = await getTranslations({ locale, namespace: "Profile" });
  return { status: "done", message: t("saved") };
}
