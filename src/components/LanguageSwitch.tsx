"use client";

import { useLocale } from "next-intl";
import { Suspense } from "react";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

// Each language is written in itself, so people can find theirs whatever the page is in.
const NAMES: Record<Locale, string> = { en: "English", el: "Ελληνικά" };

function LanguageLinks({ pathname }: { pathname: string }) {
  const current = useLocale();

  return routing.locales.map(locale => (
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
  ));
}

function CurrentPageLinks() {
  return <LanguageLinks pathname={usePathname()} />;
}

// On pages with a variable in their address (/events/[id]), the address is unknown when the page is built.
// Suspense lets the rest be built anyway; until the address is known, the links go to the home page.
export function LanguageSwitch({ label }: { label: string }) {
  return (
    <nav aria-label={label} className="flex">
      <Suspense fallback={<LanguageLinks pathname="/" />}>
        <CurrentPageLinks />
      </Suspense>
    </nav>
  );
}
