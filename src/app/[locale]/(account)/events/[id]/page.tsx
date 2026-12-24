import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { Checklist } from "@/components/Checklist";
import { Confetti } from "@/components/Confetti";
import { RsvpButtons } from "@/components/RsvpButtons";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { leaveEventAction } from "@/lib/event-change-actions";
import { RSVPS } from "@/lib/event-rules";
import { saveRsvpAction, showAsContributorAction } from "@/lib/event-task-actions";
import { getChecklist } from "@/lib/event-tasks";
import { getEvent } from "@/lib/events";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

type Props = PageProps<"/[locale]/events/[id]">;

// Always the same title: a real one would show up for people who may not know about the event.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Event" });
  return { title: t("pageTitle") };
}

// The id is unknown when the app is built, so everything that needs `params` waits inside <Suspense>.
export default function EventPage(props: Props) {
  return (
    <Suspense>
      <Event {...props} />
    </Suspense>
  );
}

async function Event({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });

  // One answer for "doesn't exist" and "you may not see it".
  const [event, checklist] = z.uuid().safeParse(id).success
    ? await Promise.all([getEvent(user.id, id), getChecklist(user.id, id)])
    : [null, null];
  if (!event) notFound();

  const t = await getTranslations({ locale, namespace: "Event" });
  const names = formatNames(locale, event.celebrants, t("you"));
  const { deleted } = await searchParams;
  const me = event.members.find(member => member.isMe);
  const isSecret = event.visibility === "secret";
  const { deletedAt } = event;
  const format = await getFormatter({ locale });
  const timeZone = deletedAt ? (await getMyProfile())?.timeZone : undefined;
  return (
    <>
      <AuthHeading title={event.title} intro={`${t(`occasions.${event.occasion}`)} · ${t("for", { names })}`} />
      <p className="rounded-2xl border border-border bg-surface p-4">
        {deletedAt ? (
          <>
            <span className="font-bold">{event.isSurprised ? t("surprise") : `${t("done")}.`}</span>{" "}
            {t("doneNote", {
              time: format.dateTime(deletedAt, { weekday: "long", hour: "numeric", minute: "2-digit", timeZone }),
            })}
          </>
        ) : (
          <>
            <span className="font-bold">{t(event.visibility)}.</span> {isSecret ? t("secretWarning", { names }) : t("openNote")}
          </>
        )}
      </p>
      {event.isSurprised && <Confetti />}
      <p>
        <span className="block text-xl font-bold">{formatDay(locale, event.day, true)}</span>
        <span className="text-muted">
          {event.daysAway < 0 ? t("daysAgo", { days: -event.daysAway }) : t("daysAway", { days: event.daysAway })}
        </span>
      </p>
      {event.canManage && (
        <p className={event.daysAway < 0 ? "rounded-2xl border border-accent bg-surface p-4" : undefined}>
          {event.daysAway < 0 && <span className="mb-1 block font-bold">{t("overdue")}</span>}
          <Link href={`/events/${id}/manage`} className="font-bold text-accent underline">
            {t("manage")}
          </Link>
        </p>
      )}
      {event.canAnswer && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("rsvpTitle")}</h2>
          <RsvpButtons
            action={saveRsvpAction}
            hidden={{ locale, eventId: id }}
            current={me?.rsvp ?? null}
            choices={RSVPS.map(value => ({ value, label: t(`rsvp.${value}`) }))}
            label={t("rsvpTitle")}
          />
          {event.isListed !== null && (
            <details>
              <summary className="min-h-6 cursor-pointer text-sm text-muted">{t(event.isListed ? "listed" : "notListed")}</summary>
              <p className="mt-2 mb-3 text-sm text-muted">{t("listedHint", { names })}</p>
              <ActionButton action={showAsContributorAction} hidden={{ locale, eventId: id, show: String(!event.isListed) }}>
                {t(event.isListed ? "hideMe" : "showMe")}
              </ActionButton>
            </details>
          )}
        </section>
      )}
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-xl font-bold">{t(event.isSurprised ? "plannedByTitle" : "membersTitle")}</h2>
          {event.canAnswer && (
            <p className="text-sm text-muted">
              {t("rsvpCount", {
                going: event.members.filter(member => member.rsvp === "going").length,
                maybe: event.members.filter(member => member.rsvp === "maybe").length,
              })}
            </p>
          )}
        </div>
        <ul className="flex flex-col gap-2">
          {event.members.map((member, index) => (
            <li key={index} className="flex justify-between gap-3 rounded-lg border border-border bg-surface p-3">
              <span className="min-w-0 wrap-anywhere">
                {member.isMe ? t("youInList") : member.name}
                {event.canAnswer && <span className="block text-sm text-muted">{t(`memberRsvp.${member.rsvp ?? "none"}`)}</span>}
              </span>
              {member.role === "admin" && <span className="shrink-0 text-sm text-muted">{t("admin")}</span>}
            </li>
          ))}
        </ul>
        {event.canInvite && (
          <Link
            href={`/events/${id}/invite`}
            className="inline-flex min-h-11 items-center self-start rounded-lg bg-accent px-5 font-bold text-on-accent"
          >
            {t("invite")}
          </Link>
        )}
      </section>
      {checklist && (
        <Checklist
          locale={locale}
          eventId={id}
          checklist={checklist}
          names={names}
          deleted={typeof deleted === "string" ? deleted : undefined}
        />
      )}
      {event.canLeave && (
        <details>
          <summary className="min-h-6 cursor-pointer text-sm text-muted">{t("leave")}</summary>
          <p className="mt-2 mb-3 text-sm text-muted">{t("leaveHint")}</p>
          <ActionButton action={leaveEventAction} hidden={{ locale, eventId: id }} danger>
            {t("leaveConfirm")}
          </ActionButton>
        </details>
      )}
      <p>
        <Link href="/" className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
