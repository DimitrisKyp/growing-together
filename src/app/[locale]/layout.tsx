import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InlineScript } from "@/components/InlineScript";
import { ServiceWorker } from "@/components/ServiceWorker";
import { SiteHeader } from "@/components/SiteHeader";
import { routing } from "@/i18n/routing";
import { commissioner } from "@/lib/fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import "../globals.css";

export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

// The bar around the page on phones: the colour of the header, in both themes.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#221a2e" },
  ],
};

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const t = await getTranslations({ locale, namespace: "App" });
  return {
    title: { default: t("name"), template: `%s | ${t("name")}` },
    description: t("description"),
    // The name under the icon on an iPhone.
    appleWebApp: { title: t("name") },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // Lets next-intl read the language without the request, so pages can be built in advance.
  setRequestLocale(locale);

  const t = await getTranslations("App");

  return (
    // The theme script changes <html> before React starts, hence suppressHydrationWarning.
    <html lang={locale} className={`${commissioner.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="flex min-h-full flex-col">
        <a href="#content" className="sr-only focus:not-sr-only focus:p-4 focus:underline">
          {t("skipToContent")}
        </a>
        {/* messages={null}: translations stay on the server; client components get their text as props. */}
        <NextIntlClientProvider messages={null}>
          <SiteHeader />
          <main id="content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 outline-none">
            {children}
          </main>
        </NextIntlClientProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
