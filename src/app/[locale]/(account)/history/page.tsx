import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthHeading } from "@/components/AuthHeading";
import { Link, redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { listHistory } from "@/lib/event-history";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/history">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "History" });
  return { title: t("title") };
}

export default async function HistoryPage({ params }: PageProps<"/[locale]/history">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("History");
  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <History locale={locale} />
      </Suspense>
    </>
  );
}

async function History({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const t = await getTranslations({ locale, namespace: "History" });
  const event = await getTranslations({ locale, namespace: "Event" });
  const history = await listHistory(user.id);

  return (
    <>
      {history.length === 0 ? (
        <p className="text-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {history.map(({ id, title, occasion, day, celebrants, contributors }) => (
            <li key={id} className="rounded-lg border border-border bg-surface p-4 wrap-anywhere">
              <h2 className="text-xl font-bold">{title}</h2>
              <p className="text-sm text-muted">
                {event(`occasions.${occasion}`)}
                {/* Empty when everybody it was for has deleted their account. */}
                {celebrants.length > 0 && ` · ${event("for", { names: formatNames(locale, celebrants, event("you")) })}`}
              </p>
              <p className="mt-1">{formatDay(locale, day, true)}</p>
              {contributors.length > 0 && (
                <p className="mt-1 text-sm">{t("plannedBy", { names: formatNames(locale, contributors, t("you")) })}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link href="/" className="font-bold text-accent underline">
          {event("back")}
        </Link>
      </p>
    </>
  );
}
