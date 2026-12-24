import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { signIn } from "@/lib/auth-actions";
import { PASSWORD_MAX_LENGTH } from "@/lib/auth-rules";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("signInTitle") };
}

export default async function SignInPage({ params, searchParams }: PageProps<"/[locale]/sign-in">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Auth");

  return (
    <>
      <AuthHeading title={t("signInTitle")} intro={t("signInIntro")} />
      <Suspense>
        <GoogleError locale={locale} searchParams={searchParams} />
      </Suspense>
      <GoogleSignIn locale={locale} />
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

// Better Auth adds ?error=... when a Google sign-in fails. Anyone can write anything in an address, so the page
// shows only our own texts for codes it knows, never the value itself.
async function GoogleError({ locale, searchParams }: { locale: Locale; searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  // access_denied: they pressed "Cancel" at Google, so there is nothing to explain.
  if (!error || error === "access_denied") return null;

  const t = await getTranslations({ locale, namespace: "Auth" });
  const messages: Record<string, string> = {
    signup_disabled: t("errorSignUpClosed"),
    account_not_linked: t("googleNotLinked"),
    email_not_verified: t("googleNotVerified"),
  };
  return (
    <p role="alert" className="font-bold text-danger">
      {(typeof error === "string" && Object.hasOwn(messages, error) && messages[error]) || t("googleFailed")}
    </p>
  );
}
