import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatDay } from "@/lib/format-day";
import { listUpcoming } from "@/lib/special-dates";
import { EventNotices } from "./EventNotices";
import { MyEvents } from "./MyEvents";

const SHOWN = 12;

// The home screen of somebody who is signed in.
export async function UpcomingDates({ locale, userId, timeZone }: { locale: Locale; userId: string; timeZone: string }) {
  const t = await getTranslations({ locale, namespace: "Upcoming" });
  const all = await listUpcoming(userId, timeZone);
  const alone = all.every(date => date.friend === null);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold text-balance">{t("title")}</h1>
        <p className="mt-2 text-muted">{alone ? t("introAlone") : t("intro")}</p>
      </div>

      <EventNotices locale={locale} userId={userId} />
      <MyEvents locale={locale} userId={userId} />

      <h2 className="text-xl font-bold">{t("datesTitle")}</h2>
      <ol className="flex flex-col gap-2">
        {all.slice(0, SHOWN).map(date => (
          <li
            key={date.key}
            className={`flex items-center justify-between gap-4 rounded-lg border bg-surface p-3 ${date.daysAway === 0 ? "border-accent" : "border-border"}`}
          >
            <div className="min-w-0 wrap-anywhere">
              {date.friend ? (
                <Link href={`/friends/${date.friend.id}`} className="font-bold text-accent underline">
                  {date.friend.name}
                </Link>
              ) : (
                <span className="font-bold">{t("you")}</span>
              )}
              <span className="block text-sm text-muted">
                {date.kind === "custom" ? date.title : t(date.kind === "birthday" ? "birthday" : "nameDay")}
                {date.turns !== null && date.turns > 0 && ` · ${t("turns", { age: date.turns })}`}
              </span>
            </div>
            <div className="shrink-0 text-right">
              <span className="block font-bold">{t("daysAway", { days: date.daysAway })}</span>
              <span className="text-sm text-muted">{formatDay(locale, date.date)}</span>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-3">
        <Link href="/events/new" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 font-bold text-on-accent">
          {t("plan")}
        </Link>
        <Link href="/friends" className="inline-flex min-h-11 items-center rounded-lg border border-control px-5 font-bold">
          {t("invite")}
        </Link>
        <Link href="/dates" className="inline-flex min-h-11 items-center rounded-lg border border-control px-5 font-bold">
          {t("addDate")}
        </Link>
        <Link href="/reminders" className="inline-flex min-h-11 items-center rounded-lg border border-control px-5 font-bold">
          {t("reminders")}
        </Link>
        <Link href="/history" className="inline-flex min-h-11 items-center rounded-lg border border-control px-5 font-bold">
          {t("history")}
        </Link>
      </div>
    </div>
  );
}
