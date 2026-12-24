import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { ChangeDayForm } from "@/components/ChangeDayForm";
import { FocusedNotice } from "@/components/FocusedNotice";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import {
  cancelEventAction,
  changeDayAction,
  completeEventAction,
  makeAdminAction,
  removeAdminAction,
  removePersonAction,
} from "@/lib/event-change-actions";
import { getManagePage } from "@/lib/event-changes";
import { MANAGE_NOTICES } from "@/lib/event-rules";
import { formatNames } from "@/lib/format-names";
import { getCurrentUser } from "@/lib/session";

type Props = PageProps<"/[locale]/events/[id]/manage">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "EventManage" });
  return { title: t("title") };
}

export default function ManagePage(props: Props) {
  return (
    <Suspense>
      <Manage {...props} />
    </Suspense>
  );
}

async function Manage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const event = z.uuid().safeParse(id).success ? await getManagePage(user.id, id) : null;
  if (!event) notFound();

  const t = await getTranslations({ locale, namespace: "EventManage" });
  const common = await getTranslations({ locale, namespace: "Event" });
  const notice = z.enum(MANAGE_NOTICES).safeParse((await searchParams).notice).data;
  const names = formatNames(locale, event.celebrants, common("you"));
  const isSecret = event.visibility === "secret";
  const hasOtherAdmin = event.people.filter(person => person.role === "admin").length > 1;

  return (
    <>
      <AuthHeading title={t("title")} intro={event.title} />
      {/* The key changes with the event, so the same notice twice in a row is announced twice. */}
      {notice && <FocusedNotice key={JSON.stringify([event.people, event.day])}>{t(`notice.${notice}`)}</FocusedNotice>}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("completeTitle")}</h2>
        {event.canComplete ? (
          <>
            <p className="text-muted">{isSecret ? t("completeSecret", { names }) : t("completeOpen")}</p>
            <ActionButton action={completeEventAction} hidden={{ locale, eventId: id }}>
              {t(isSecret ? "completeAndReveal" : "complete")}
            </ActionButton>
          </>
        ) : (
          <p className="text-muted">{t("completeLater")}</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("dayTitle")}</h2>
        <ChangeDayForm
          key={event.day}
          action={changeDayAction}
          hidden={{ locale, eventId: id }}
          day={event.day}
          firstDay={event.today}
          text={{ day: t("newDay"), hint: t("dayHint"), submit: t("changeDay"), pending: t("saving") }}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-xl font-bold">{t("peopleTitle")}</h2>
          <p className="text-sm text-muted">{t("peopleHint")}</p>
        </div>
        <ul className="flex flex-col gap-2">
          {event.people.map(person => {
            const hidden = { locale, eventId: id, id: person.id };
            const name = person.isMe ? common("youInList") : person.name;
            const canStepDown = person.role === "admin" && hasOtherAdmin;
            const canBeRemoved = !person.isMe && !person.isCelebrant;
            return (
              <li key={person.id} className="rounded-lg border border-border bg-surface p-3">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere">{name}</span>
                  {person.role === "admin" && <span className="shrink-0 text-sm text-muted">{common("admin")}</span>}
                </div>
                {(person.role === "member" || canStepDown || canBeRemoved) && (
                  <details className="mt-1">
                    <summary aria-label={t("changeLabel", { name })} className="min-h-6 cursor-pointer text-sm text-muted">
                      {t("change")}
                    </summary>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {person.role === "member" && (
                        <ActionButton action={makeAdminAction} hidden={hidden}>
                          {t("makeAdmin")}
                        </ActionButton>
                      )}
                      {canStepDown && (
                        <ActionButton action={removeAdminAction} hidden={hidden}>
                          {t("removeAdmin")}
                        </ActionButton>
                      )}
                      {canBeRemoved && (
                        <ActionButton action={removePersonAction} hidden={hidden} danger>
                          {t("remove")}
                        </ActionButton>
                      )}
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
        <p>
          <Link href={`/events/${id}/invite`} className="font-bold text-accent underline">
            {common("invite")}
          </Link>
        </p>
      </section>

      {/* Closed at first, so nobody cancels a party with one wrong tap. */}
      <details>
        <summary className="min-h-6 cursor-pointer text-sm text-muted">{t("cancel")}</summary>
        <p className="mt-2 mb-3 text-sm text-muted">{t("cancelHint")}</p>
        <ActionButton action={cancelEventAction} hidden={{ locale, eventId: id }} danger>
          {t("cancelConfirm")}
        </ActionButton>
      </details>
      <p>
        <Link href={`/events/${id}`} className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
