import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ApplyProfileTheme } from "@/components/ApplyProfileTheme";
import { UpcomingDates } from "@/components/UpcomingDates";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // No fallback with the welcome text: people who are signed in would see it flash by on every visit. Visitors have no
  // session to look up, so they hardly wait.
  return (
    <Suspense>
      <Home locale={locale} />
    </Suspense>
  );
}

async function Home({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return <Welcome locale={locale} />;
  // Signed in, but onboarding isn't finished.
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });
  return (
    <>
      <ApplyProfileTheme theme={profile.theme} />
      <UpcomingDates locale={locale} userId={user.id} timeZone={profile.timeZone} />
    </>
  );
}

async function Welcome({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "Home" });
  const eventTypes = [
    { title: t("secretTitle"), text: t("secretText") },
    { title: t("openTitle"), text: t("openText") },
    { title: t("selfTitle"), text: t("selfText") },
  ];

  return (
    <>
      <h1 className="max-w-3xl text-4xl font-bold text-balance sm:text-5xl">{t("title")}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">{t("intro")}</p>
      <ul className="mt-10 grid gap-4 sm:grid-cols-3">
        {eventTypes.map(({ title, text }) => (
          <li key={title} className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="text-xl font-bold text-accent">{title}</h2>
            <p className="mt-2">{text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-10 text-muted">{t("status")}</p>
    </>
  );
}
