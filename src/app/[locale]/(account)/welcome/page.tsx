import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { ProfileForm } from "@/components/ProfileForm";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getMyProfile } from "@/lib/profile";
import { finishOnboarding } from "@/lib/profile-actions";
import { profileFormProps } from "@/lib/profile-form-props";
import { getCurrentUser } from "@/lib/session";
import { DEFAULT_TIME_ZONE } from "@/lib/time-zone";

export async function generateMetadata({ params }: PageProps<"/[locale]/welcome">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Profile" });
  return { title: t("welcomeTitle") };
}

// Onboarding: the home page brings everyone here who is signed in without a profile.
export default async function WelcomePage({ params }: PageProps<"/[locale]/welcome">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Profile");

  return (
    <>
      <AuthHeading title={t("welcomeTitle")} intro={t("welcomeIntro")} />
      <Suspense>
        <Onboarding locale={locale} />
      </Suspense>
    </>
  );
}

async function Onboarding({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (await getMyProfile()) return redirect({ href: "/", locale });

  const props = await profileFormProps(locale, DEFAULT_TIME_ZONE);
  const t = await getTranslations({ locale, namespace: "Profile" });
  return (
    <ProfileForm
      {...props}
      settings={undefined}
      text={{ ...props.text, submit: t("welcomeSubmit") }}
      action={finishOnboarding}
      values={{ name: user.name, roastLevel: "mild" }}
    />
  );
}
