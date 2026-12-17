import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InlineScript } from "@/components/InlineScript";
import { routing } from "@/i18n/routing";
import { commissioner } from "@/lib/fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = { title: "404 | Growing Together" };

// Shown for addresses that match no page. It is built in advance as complete HTML, so it works without JavaScript,
// but it can't know the visitor's language: it shows every language. It replaces the whole document, layout included.
export default async function GlobalNotFound() {
  const messages = await Promise.all(
    routing.locales.map(async locale => {
      const t = await getTranslations({ locale, namespace: "NotFound" });
      return { locale, title: t("title"), text: t("text"), back: t("back") };
    }),
  );

  return (
    <html lang={routing.defaultLocale} className={`${commissioner.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body>
        <main className="mx-auto flex max-w-5xl flex-col gap-14 px-4 py-16">
          {messages.map(({ locale, title, text, back }) => (
            <section key={locale} lang={locale}>
              <h1 className="text-4xl font-bold">{title}</h1>
              <p className="mt-4 text-lg text-muted">{text}</p>
              <a href={`/${locale}`} className="mt-8 inline-flex min-h-11 items-center rounded-lg bg-accent px-5 font-bold text-on-accent">
                {back}
              </a>
            </section>
          ))}
        </main>
      </body>
    </html>
  );
}
