import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { harmlessName, MESSAGES } from "./auth-emails";
import type { UpcomingDate } from "./special-dates";

export type ReminderDate = Pick<UpcomingDate, "kind" | "title" | "daysAway" | "turns"> & { friend: { name: string } };

const MAX_PUSH_LINES = 4;

// One message for everything that is due today, as a notification and as an email.
export function reminderMessage(locale: Locale, dates: ReminderDate[], siteUrl: string) {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "ReminderMessage" });
  const lines = dates.map(({ friend, kind, title, daysAway, turns }) => {
    // Friends typed the names and titles, and mail apps turn anything like an address into a link.
    const what = kind === "custom" ? harmlessName(title ?? "") : t(kind === "birthday" ? "birthday" : "nameDay");
    const line = t("line", { name: harmlessName(friend.name), what, when: t("when", { days: daysAway }) });
    return turns !== null && turns > 0 ? t("lineWithAge", { line, age: turns }) : line;
  });

  const advice = t(dates.some(date => date.daysAway === 0) ? "adviceToday" : "adviceLater");
  const title = lines.length === 1 ? lines[0] : t("titleMany", { count: lines.length });
  const shown = lines.slice(0, MAX_PUSH_LINES);
  const more = lines.length - shown.length;
  const home = `/${locale}`;
  return {
    push: {
      title,
      body: lines.length === 1 ? advice : [...shown, ...(more > 0 ? [t("more", { count: more })] : [])].join("\n"),
      path: home,
    },
    email: {
      subject: title,
      text: t("email", {
        lines: lines.join("\n"),
        advice,
        link: new URL(home, siteUrl).href,
        settings: new URL(`${home}/reminders`, siteUrl).href,
      }),
    },
  };
}
