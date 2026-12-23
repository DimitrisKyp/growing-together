import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { routing } from "@/i18n/routing";
import { requestPasswordReset } from "@/lib/auth-actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/forgot-password">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage({ params }: PageProps<"/[locale]/forgot-password">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Auth");

  return (
    <>
      <AuthHeading title={t("forgotTitle")} intro={t("forgotIntro")} />
      <AuthForm
        action={requestPasswordReset}
        hidden={{ locale }}
        submitLabel={t("forgotSubmit")}
        pendingLabel={t("working")}
        fields={[{ name: "email", label: t("email"), type: "email", autoComplete: "email" }]}
      />
    </>
  );
}
