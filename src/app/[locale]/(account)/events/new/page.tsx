import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { EventForm } from "@/components/EventForm";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { dayIn, formatIsoDay } from "@/lib/calendar";
import { createEventAction } from "@/lib/event-actions";
import { EVENT_TITLE_MAX_LENGTH, EVENT_VISIBILITIES, OCCASIONS } from "@/lib/event-rules";
import { listFriends } from "@/lib/friends";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";
import { listUpcoming } from "@/lib/special-dates";

export async function generateMetadata({ params }: PageProps<"/[locale]/events/new">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "EventForm" });
  return { title: t("pageTitle") };
}

export default async function NewEventPage({ params }: PageProps<"/[locale]/events/new">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("EventForm");

  return (
    <>
      <AuthHeading title={t("pageTitle")} intro={t("intro")} />
      <Suspense>
        <NewEvent locale={locale} />
      </Suspense>
    </>
  );
}

async function NewEvent({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });

  const t = await getTranslations({ locale, namespace: "EventForm" });
  const event = await getTranslations({ locale, namespace: "Event" });
  const [friends, upcoming] = await Promise.all([listFriends(user.id), listUpcoming(user.id, profile.timeZone)]);
  // Dates this person can already see on the home page.
  const nextDays = (id: string | null) =>
    Object.fromEntries(
      upcoming.filter(date => (date.friend?.id ?? null) === id && date.kind !== "custom").map(date => [date.kind, formatIsoDay(date.date)]),
    );

  return (
    <EventForm
      action={createEventAction}
      locale={locale}
      people={[
        ...friends.map(friend => ({ ...friend, isMe: false, nextDays: nextDays(friend.id) })),
        { id: user.id, name: t("me"), isMe: true, nextDays: nextDays(null) },
      ]}
      occasions={OCCASIONS.map(value => ({ value, label: event(`occasions.${value}`) }))}
      visibilities={EVENT_VISIBILITIES.map(value => ({ value, label: event(value), hint: t(`visibilityHints.${value}`) }))}
      titleMaxLength={EVENT_TITLE_MAX_LENGTH}
      firstDay={formatIsoDay(dayIn(profile.timeZone, new Date()))}
      text={{
        who: t("who"),
        whoHint: friends.length > 0 ? t("whoHint") : t("whoHintAlone"),
        occasion: t("occasion"),
        choose: t("choose"),
        title: t("title"),
        titleHint: t("titleHint"),
        day: t("day"),
        dayFilledIn: t("dayFilledIn"),
        visibility: t("visibility"),
        visibilityHint: t("visibilityHint"),
        ownIsOpen: t("ownIsOpen"),
        submit: t("submit"),
        pending: t("pending"),
      }}
    />
  );
}
