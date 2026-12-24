import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { signOut } from "@/lib/auth-actions";
import { getCurrentUser } from "@/lib/session";
import { KeepSignedIn } from "./KeepSignedIn";

// Reads the session, so SiteHeader wraps it in <Suspense>: the rest of the header is built in advance.
export async function AccountMenu() {
  const [user, locale, t] = await Promise.all([getCurrentUser(), getLocale(), getTranslations("Account")]);

  if (!user) {
    return (
      <Link href="/sign-in" className="flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-accent underline">
        {t("signIn")}
      </Link>
    );
  }

  // A form, not a link: signing out changes something, and a link could be triggered by a prefetch or
  // another site. It also works before JavaScript has loaded.
  return (
    <form action={signOut} className="flex items-center gap-3">
      {user.sessionNeedsRefresh && <KeepSignedIn />}
      <input type="hidden" name="locale" value={locale} />
      <Link href="/friends" className="flex min-h-11 items-center text-sm font-bold text-accent underline">
        {t("friends")}
      </Link>
      <Link
        href="/profile"
        aria-label={t("profile", { name: user.name })}
        className="flex min-h-11 items-center text-sm text-muted underline"
      >
        <span className="max-w-40 truncate">{user.name}</span>
      </Link>
      <button type="submit" className="min-h-11 rounded-lg border border-control px-3 text-sm">
        {t("signOut")}
      </button>
    </form>
  );
}

export function AccountMenuPlaceholder() {
  return <span aria-hidden className="min-h-11 w-20" />;
}
