import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { resetPassword } from "@/lib/auth-actions";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-rules";

export async function generateMetadata({ params }: PageProps<"/[locale]/reset-password">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("resetTitle") };
}

// The email link goes to Better Auth first, which checks the token and sends the browser here with
// ?token=... when it is valid, or ?error=INVALID_TOKEN when it isn't.
export default async function ResetPasswordPage({ params, searchParams }: PageProps<"/[locale]/reset-password">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Auth");

  return (
    <>
      <AuthHeading title={t("resetTitle")} />
      {/* The address is only known per request; the heading above is built in advance. */}
      <Suspense>
        <ResetPasswordForm locale={locale} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ResetPasswordForm({
  locale,
  searchParams,
}: {
  locale: Locale;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Auth" });

  if (typeof token !== "string" || !token) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-5">
        <p>{t("resetInvalid")}</p>
        <Link href="/forgot-password" className="mt-3 inline-block font-bold text-accent underline">
          {t("resetRequestNew")}
        </Link>
      </div>
    );
  }

  return (
    <AuthForm
      action={resetPassword}
      hidden={{ locale, token }}
      submitLabel={t("resetSubmit")}
      pendingLabel={t("working")}
      fields={[
        {
          name: "password",
          label: t("newPassword"),
          type: "password",
          autoComplete: "new-password",
          minLength: PASSWORD_MIN_LENGTH,
          maxLength: PASSWORD_MAX_LENGTH,
          hint: t("passwordHint", { min: PASSWORD_MIN_LENGTH }),
        },
      ]}
      afterDone={
        <Link href="/sign-in" className="mt-3 inline-block font-bold text-accent underline">
          {t("signInLink")}
        </Link>
      }
    />
  );
}
