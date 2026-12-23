import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { signIn } from "@/lib/auth-actions";
import { PASSWORD_MAX_LENGTH } from "@/lib/auth-rules";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("signInTitle") };
}

export default async function SignInPage({ params }: PageProps<"/[locale]/sign-in">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Auth");

  return (
    <>
      <AuthHeading title={t("signInTitle")} intro={t("signInIntro")} />
      <AuthForm
        action={signIn}
        hidden={{ locale }}
        submitLabel={t("signInSubmit")}
        pendingLabel={t("working")}
        fields={[
          { name: "email", label: t("email"), type: "email", autoComplete: "email" },
          {
            name: "password",
            label: t("password"),
            type: "password",
            autoComplete: "current-password",
            maxLength: PASSWORD_MAX_LENGTH,
          },
        ]}
      />
      <p>
        <Link href="/forgot-password" className="text-accent underline">
          {t("forgotLink")}
        </Link>
      </p>
      <p className="text-muted">
        {t("noAccount")}{" "}
        <Link href="/sign-up" className="font-bold text-accent underline">
          {t("signUpLink")}
        </Link>
      </p>
    </>
  );
}
