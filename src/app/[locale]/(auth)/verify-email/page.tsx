import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/verify-email">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("verifiedTitle") };
}

// Better Auth checks the emailed link at /api/auth/verify-email, signs the person in, and sends them here,
// adding ?error=... when the link was expired or already used.
export default async function VerifyEmailPage({ params, searchParams }: PageProps<"/[locale]/verify-email">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <Suspense>
      <VerifyEmailResult locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function VerifyEmailResult({
  locale,
  searchParams,
}: {
  locale: Locale;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Auth" });

  if (error) {
    return (
      <>
        <AuthHeading title={t("verifyFailedTitle")} intro={t("verifyFailedText")} />
        <Link href="/sign-in" className="inline-flex min-h-11 items-center self-start rounded-lg bg-accent px-5 font-bold text-on-accent">
          {t("signInLink")}
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading title={t("verifiedTitle")} intro={t("verifiedText")} />
      <Link href="/" className="inline-flex min-h-11 items-center self-start rounded-lg bg-accent px-5 font-bold text-on-accent">
        {t("verifiedContinue")}
      </Link>
    </>
  );
}
