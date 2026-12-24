import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { PushSettings } from "@/components/PushSettings";
import { ReminderForm } from "@/components/ReminderForm";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getMyProfile } from "@/lib/profile";
import { getSubscribedEndpoint, pushPublicKey } from "@/lib/push";
import { savePreferencesAction } from "@/lib/reminder-actions";
import { getReminderPreferences } from "@/lib/reminder-preferences";
import { DAYS_BEFORE_CHOICES, REMINDER_CHANNELS } from "@/lib/reminder-rules";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/reminders">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Reminders" });
  return { title: t("title") };
}

export default async function RemindersPage({ params }: PageProps<"/[locale]/reminders">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Reminders");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <Reminders locale={locale} />
      </Suspense>
    </>
  );
}

async function Reminders({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });

  return (
    <>
      <Preferences locale={locale} userId={user.id} />
      <ThisDevice locale={locale} sessionId={user.sessionId} />
    </>
  );
}

async function Preferences({ locale, userId }: { locale: Locale; userId: string }) {
  const t = await getTranslations({ locale, namespace: "Reminders" });
  const { daysBefore, channel, paused, friends } = await getReminderPreferences(userId);
  return (
    <ReminderForm
      action={savePreferencesAction}
      locale={locale}
      values={{
        daysBefore: daysBefore.join(),
        channel,
        paused: paused ? "on" : "",
        mutedFriends: friends
          .filter(friend => friend.isMuted)
          .map(friend => friend.id)
          .join(),
      }}
      days={DAYS_BEFORE_CHOICES.map(day => ({ value: String(day), label: t("daysBefore", { days: day }) }))}
      channels={REMINDER_CHANNELS.map(value => ({ value, label: t(`channels.${value}`), hint: t(`channelHints.${value}`) }))}
      friends={friends.map(friend => ({ value: friend.id, label: friend.name }))}
      text={{
        days: t("days"),
        channel: t("channel"),
        paused: t("paused"),
        pausedHint: t("pausedHint"),
        muted: t("muted"),
        mutedHint: t("mutedHint"),
        submit: t("save"),
        pending: t("saving"),
      }}
    />
  );
}

async function ThisDevice({ locale, sessionId }: { locale: Locale; sessionId: string }) {
  const t = await getTranslations({ locale, namespace: "Push" });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{t("title")}</h2>
      {pushPublicKey ? (
        <PushSettings
          locale={locale}
          publicKey={pushPublicKey}
          savedEndpoint={await getSubscribedEndpoint(sessionId)}
          text={{
            loading: t("loading"),
            on: t("on"),
            off: t("off"),
            denied: t("denied"),
            unsupported: t("unsupported"),
            turnOn: t("turnOn"),
            turnOff: t("turnOff"),
            test: t("test"),
            working: t("working"),
            sent: t("sent"),
            failed: t("failed"),
            tooMany: t("tooMany"),
            turnOnFailed: t("turnOnFailed"),
            installTitle: t("installTitle"),
            installWhy: t("installWhy"),
            installSteps: [t("installStep1"), t("installStep2"), t("installStep3")],
            installAfter: t("installAfter"),
          }}
        />
      ) : (
        <p>{t("notSetUp")}</p>
      )}
    </section>
  );
}
