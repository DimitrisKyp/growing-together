import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { listEvents } from "@/lib/events";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";

export async function MyEvents({ locale, userId }: { locale: Locale; userId: string }) {
  const events = await listEvents(userId);
  if (events.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "Event" });

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{t("listTitle")}</h2>
      <ul className="flex flex-col gap-2">
        {events.map(event => (
          <li key={event.id} className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-3">
            <div className="min-w-0 wrap-anywhere">
              <Link href={`/events/${event.id}`} className="font-bold text-accent underline">
                {event.title}
              </Link>
              <span className="block text-sm text-muted">
                {t(event.visibility)} · {t("for", { names: formatNames(locale, event.celebrants, t("you")) })}
              </span>
            </div>
            <div className="shrink-0 text-right">
              <span className="block font-bold">
                {event.daysAway < 0 ? t("daysAgo", { days: -event.daysAway }) : t("daysAway", { days: event.daysAway })}
              </span>
              <span className="text-sm text-muted">{formatDay(locale, event.day)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
