import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { signUp } from "@/lib/auth-actions";
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-rules";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-up">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("signUpTitle") };
}

export default async function SignUpPage({ params }: PageProps<"/[locale]/sign-up">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Auth");

  return (
    <>
      <AuthHeading title={t("signUpTitle")} intro={t("signUpIntro")} />
      <GoogleSignIn locale={locale} />
      <AuthForm
        action={signUp}
        hidden={{ locale }}
        submitLabel={t("signUpSubmit")}
        pendingLabel={t("working")}
        fields={[
          { name: "name", label: t("name"), type: "text", autoComplete: "name", maxLength: NAME_MAX_LENGTH },
          { name: "email", label: t("email"), type: "email", autoComplete: "email" },
          {
            name: "password",
            label: t("password"),
            type: "password",
            // Tells password managers to suggest a strong new password.
            autoComplete: "new-password",
            minLength: PASSWORD_MIN_LENGTH,
            maxLength: PASSWORD_MAX_LENGTH,
            hint: t("passwordHint", { min: PASSWORD_MIN_LENGTH }),
          },
        ]}
      />
      <p className="text-muted">
        {t("haveAccount")}{" "}
        <Link href="/sign-in" className="font-bold text-accent underline">
          {t("signInLink")}
        </Link>
      </p>
    </>
  );
}
