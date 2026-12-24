import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { ProfileForm } from "@/components/ProfileForm";
import { Link, redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getMyProfile } from "@/lib/profile";
import { updateProfile } from "@/lib/profile-actions";
import { profileFormProps } from "@/lib/profile-form-props";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/profile">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Profile" });
  return { title: t("title") };
}

export default async function ProfilePage({ params }: PageProps<"/[locale]/profile">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Profile");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <p>
        <Link href="/dates" className="font-bold text-accent underline">
          {t("datesLink")}
        </Link>
      </p>
      <p>
        <Link href="/reminders" className="font-bold text-accent underline">
          {t("remindersLink")}
        </Link>
      </p>
      <Suspense>
        <MyProfile locale={locale} />
      </Suspense>
    </>
  );
}

async function MyProfile({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });

  return (
    <ProfileForm
      {...await profileFormProps(locale, profile.timeZone)}
      action={updateProfile}
      values={{
        name: user.name,
        birthDay: String(profile.birthDay),
        birthMonth: String(profile.birthMonth),
        birthYear: String(profile.birthYear ?? ""),
        showBirthYear: profile.showBirthYear ? "on" : "",
        hiddenFromFriendLists: profile.hiddenFromFriendLists ? "on" : "",
        language: profile.language,
        timeZone: profile.timeZone,
        theme: profile.theme,
        roastLevel: profile.roastLevel,
      }}
    />
  );
}
