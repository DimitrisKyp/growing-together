import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { listReceivedInvitations } from "@/lib/event-invitations";
import { listEvents } from "@/lib/events";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";

export async function MyEvents({ locale, userId }: { locale: Locale; userId: string }) {
  const [events, invitations] = await Promise.all([listEvents(userId), listReceivedInvitations(userId)]);
  if (events.length + invitations.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "Event" });

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{t("listTitle")}</h2>
      <ul className="flex flex-col gap-2">
        {invitations.map(invitation => (
          <li key={invitation.id} className="rounded-lg border border-accent bg-surface p-3 wrap-anywhere">
            <Link href={`/events/invitations/${invitation.id}`} className="font-bold text-accent underline">
              {invitation.visibility === "open" ? invitation.title : t("secretInvitation")}
            </Link>
            <span className="block text-sm text-muted">{t("invitedBy", { name: invitation.inviter })}</span>
          </li>
        ))}
        {events.map(event => (
          <li key={event.id} className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-3">
            <div className="min-w-0 wrap-anywhere">
              <Link href={`/events/${event.id}`} className="font-bold text-accent underline">
                {event.title}
              </Link>
              <span className="block text-sm text-muted">
                {t(event.isCompleted ? "done" : event.visibility)} · {t("for", { names: formatNames(locale, event.celebrants, t("you")) })}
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
