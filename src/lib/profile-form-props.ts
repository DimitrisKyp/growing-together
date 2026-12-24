import "server-only";
import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { NAME_MAX_LENGTH } from "./auth-rules";
import { ROAST_LEVELS } from "./profile-rules";
import { THEME_CHOICES } from "./theme";

// The texts and choices ProfileForm needs. Translations stay on the server, so it receives them as props.
export async function profileFormProps(locale: Locale) {
  const t = await getTranslations({ locale, namespace: "Profile" });
  const theme = await getTranslations({ locale, namespace: "Theme" });
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });

  return {
    locale,
    nameMaxLength: NAME_MAX_LENGTH,
    text: {
      name: t("name"),
      birthday: t("birthday"),
      birthdayHint: t("birthdayHint"),
      day: t("day"),
      month: t("month"),
      year: t("year"),
      choose: t("choose"),
      roastLevel: t("roastLevel"),
      submit: t("save"),
      pending: t("saving"),
    },
    months: Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName.format(Date.UTC(2000, i, 1)) })),
    roastLevels: ROAST_LEVELS.map(value => ({ value, label: t(`roast.${value}`), hint: t(`roastHint.${value}`) })),
    settings: {
      showBirthYear: t("showBirthYear"),
      hide: t("hide"),
      hideHint: t("hideHint"),
      language: t("language"),
      languages: routing.locales.map(value => ({ value, label: new Intl.DisplayNames(value, { type: "language" }).of(value) ?? value })),
      theme: t("theme"),
      themeHint: t("themeHint"),
      themes: THEME_CHOICES.map(value => ({ value, label: theme(value) })),
    },
  };
}
