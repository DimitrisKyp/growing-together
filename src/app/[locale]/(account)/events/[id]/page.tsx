import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AuthHeading } from "@/components/AuthHeading";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getEvent } from "@/lib/events";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";
import { getCurrentUser } from "@/lib/session";

type Params = PageProps<"/[locale]/events/[id]">["params"];

// Always the same title: a real one would show up for people who may not know about the event.
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Event" });
  return { title: t("pageTitle") };
}

// The id is unknown when the app is built, so everything that needs `params` waits inside <Suspense>.
export default function EventPage({ params }: PageProps<"/[locale]/events/[id]">) {
  return (
    <Suspense>
      <Event params={params} />
    </Suspense>
  );
}

async function Event({ params }: { params: Params }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });

  // One answer for "doesn't exist" and "you may not see it".
  const event = z.uuid().safeParse(id).success ? await getEvent(user.id, id) : null;
  if (!event) notFound();

  const t = await getTranslations({ locale, namespace: "Event" });
  const names = formatNames(locale, event.celebrants, t("you"));
  const isSecret = event.visibility === "secret" && event.stage === "planning";
  return (
    <>
      <AuthHeading title={event.title} intro={`${t(`occasions.${event.occasion}`)} · ${t("for", { names })}`} />
      <p className="rounded-2xl border border-border bg-surface p-4">
        <span className="font-bold">{t(event.visibility)}.</span> {isSecret ? t("secretWarning", { names }) : t("openNote")}
      </p>
      <p>
        <span className="block text-xl font-bold">{formatDay(locale, event.day, true)}</span>
        <span className="text-muted">
          {event.daysAway < 0 ? t("daysAgo", { days: -event.daysAway }) : t("daysAway", { days: event.daysAway })}
        </span>
      </p>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("membersTitle")}</h2>
        <ul className="flex flex-col gap-2">
          {event.members.map((member, index) => (
            <li key={index} className="flex justify-between gap-3 rounded-lg border border-border bg-surface p-3">
              <span className="min-w-0 wrap-anywhere">{member.isMe ? t("youInList") : member.name}</span>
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
      <p>
        <Link href="/" className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
