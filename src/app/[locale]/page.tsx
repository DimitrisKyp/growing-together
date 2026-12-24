import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProfileGate } from "@/components/ProfileGate";
import { routing } from "@/i18n/routing";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("Home");
  const eventTypes = [
    { title: t("secretTitle"), text: t("secretText") },
    { title: t("openTitle"), text: t("openText") },
    { title: t("selfTitle"), text: t("selfText") },
  ];

  return (
    <>
      <Suspense>
        <ProfileGate locale={locale} />
      </Suspense>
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
