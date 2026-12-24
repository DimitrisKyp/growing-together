import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { dismissNoticesAction } from "@/lib/event-change-actions";
import { listNotices } from "@/lib/event-notices";
import { ActionButton } from "./ActionButton";

// News about events. The notifications say only that there is some; this says what.
export async function EventNotices({ locale, userId }: { locale: Locale; userId: string }) {
  const notices = await listNotices(userId);
  if (notices.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "EventNotice" });

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-accent bg-surface p-4">
      <h2 className="text-xl font-bold">{t("title")}</h2>
      <ul className="flex flex-col gap-3">
        {notices.map(({ id, kind, title, eventId }) => (
          <li key={id} className="wrap-anywhere">
            {kind === "cancelled" ? (
              <span className="font-bold">{title}</span>
            ) : (
              <Link
                href={kind === "overdue" ? `/events/${eventId}/manage` : `/events/${eventId}`}
                className="font-bold text-accent underline"
              >
                {title}
              </Link>
            )}
            <span className="block text-sm text-muted">{t(kind)}</span>
          </li>
        ))}
      </ul>
      <ActionButton action={dismissNoticesAction} hidden={{ locale, ids: notices.map(({ id }) => id).join() }}>
        {t("dismiss")}
      </ActionButton>
    </section>
  );
}
