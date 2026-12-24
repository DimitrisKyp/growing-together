import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { DateForm } from "@/components/DateForm";
import { FocusedNotice } from "@/components/FocusedNotice";
import { Link, redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { addDateAction, deleteDateAction } from "@/lib/date-actions";
import { DATE_TITLE_MAX_LENGTH } from "@/lib/date-rules";
import { formatDay, monthOptions } from "@/lib/format-day";
import { FEASTS } from "@/lib/easter";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";
import { listMyDates } from "@/lib/special-dates";

export async function generateMetadata({ params }: PageProps<"/[locale]/dates">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Dates" });
  return { title: t("title") };
}

export default async function DatesPage({ params, searchParams }: PageProps<"/[locale]/dates">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Dates");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <MyDates locale={locale} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function MyDates({ locale, searchParams }: { locale: Locale; searchParams: Promise<{ notice?: string | string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });

  const { notice } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Dates" });
  const dates = await listMyDates(user.id, profile.timeZone);
  const nameOf = (date: (typeof dates)[number]) => date.title ?? t("nameDay");
  const hasNameDay = dates.some(date => date.kind === "name_day");

  return (
    <>
      {/* The key changes with the list, so the same notice twice in a row is announced twice. */}
      {notice === "deleted" && <FocusedNotice key={dates.map(date => date.id).join()}>{t("deleted")}</FocusedNotice>}

      <ul className="flex flex-col gap-2">
        <li className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
          <span>
            <span className="font-bold">{t("birthday")}</span>
            <span className="block text-sm text-muted">{formatDay(locale, { day: profile.birthDay, month: profile.birthMonth })}</span>
          </span>
          <Link href="/profile" className="flex min-h-11 items-center px-2 text-sm font-bold text-accent underline">
            {t("changeBirthday")}
          </Link>
        </li>
        {dates.map(date => (
          <li key={date.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
            <span className="min-w-0 wrap-anywhere">
              <span className="font-bold">{nameOf(date)}</span>
              <span className="block text-sm text-muted">
                {"feast" in date.when
                  ? t("movesNext", { feast: t(`feasts.${date.when.feast}`), date: formatDay(locale, date.next, true) })
                  : formatDay(locale, date.when)}
              </span>
            </span>
            <ActionButton action={deleteDateAction} hidden={{ locale, id: date.id }} label={t("deleteLabel", { title: nameOf(date) })}>
              {t("delete")}
            </ActionButton>
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("addTitle")}</h2>
        <DateForm
          action={addDateAction}
          locale={locale}
          months={monthOptions(locale)}
          // One name day each, so it is no longer offered once it is there.
          kinds={[
            ...(hasNameDay
              ? []
              : [
                  { value: "name_day", label: t("nameDay") },
                  { value: "moving", label: t("movingNameDay") },
                ]),
            { value: "custom", label: t("custom") },
          ]}
          feasts={FEASTS.map(value => ({ value, label: t(`feasts.${value}`) }))}
          defaultKind={hasNameDay ? "custom" : "name_day"}
          titleMaxLength={DATE_TITLE_MAX_LENGTH}
          text={{
            kind: t("kind"),
            title: t("name"),
            titleHint: t("nameHint"),
            feast: t("feast"),
            feastHint: t("feastHint"),
            when: t("when"),
            day: t("day"),
            month: t("month"),
            choose: t("choose"),
            submit: t("add"),
            pending: t("adding"),
          }}
        />
      </section>
    </>
  );
}
