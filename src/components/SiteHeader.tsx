import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { THEMES } from "@/lib/theme";
import { AccountMenu, AccountMenuPlaceholder } from "./AccountMenu";
import { LanguageSwitch } from "./LanguageSwitch";
import { ThemeSelect } from "./ThemeSelect";

export function SiteHeader() {
  const app = useTranslations("App");
  const language = useTranslations("Language");
  const theme = useTranslations("Theme");

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="flex min-h-11 items-center text-lg font-bold text-accent">
          {app("name")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <LanguageSwitch label={language("label")} />
          <ThemeSelect
            label={theme("label")}
            options={[{ value: "system", label: theme("system") }, ...THEMES.map(value => ({ value, label: theme(value) }))]}
          />
          <Suspense fallback={<AccountMenuPlaceholder />}>
            <AccountMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
