"use client";

import { useLocale } from "next-intl";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

// Each language is written in itself, so people can find theirs whatever the page is in.
const NAMES: Record<Locale, string> = { en: "English", el: "Ελληνικά" };

export function LanguageSwitch({ label }: { label: string }) {
  const current = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={label} className="flex">
      {routing.locales.map(locale => (
        // A plain link on purpose: the language belongs to the root layout, and a client-side switch would keep
        // the old layout hidden in the page (duplicate ids) and lose the theme set on <html>.
        <a
          key={locale}
          href={getPathname({ href: pathname, locale })}
          lang={locale}
          hrefLang={locale}
          aria-current={locale === current ? "true" : undefined}
          className="flex min-h-11 items-center rounded-lg px-3 text-sm text-muted hover:text-foreground aria-[current=true]:font-bold aria-[current=true]:text-foreground aria-[current=true]:underline"
        >
          {NAMES[locale]}
        </a>
      ))}
    </nav>
  );
}
