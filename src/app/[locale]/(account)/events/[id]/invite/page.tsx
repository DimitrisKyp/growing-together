import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { FocusedNotice } from "@/components/FocusedNotice";
import { InviteToEventForm } from "@/components/InviteToEventForm";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cancelEventInvitationAction, inviteToEventAction } from "@/lib/event-invitation-actions";
import { getInvitePage } from "@/lib/event-invitations";
import { formatNames } from "@/lib/format-names";
import { getCurrentUser } from "@/lib/session";

type Props = PageProps<"/[locale]/events/[id]/invite">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "EventInvite" });
  return { title: t("title") };
}

export default function InvitePage(props: Props) {
  return (
    <Suspense>
      <Invite {...props} />
    </Suspense>
  );
}

async function Invite({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  const page = z.uuid().safeParse(id).success ? await getInvitePage(user.id, id) : null;
  if (!page) notFound();

  const t = await getTranslations({ locale, namespace: "EventInvite" });
  const event = await getTranslations({ locale, namespace: "Event" });
  const { notice } = await searchParams;
  const names = formatNames(locale, page.celebrants, event("you"));
  const nobodyLeft = page.friends.length + page.friendsOfFriends.length === 0;

  return (
    <>
      <AuthHeading title={t("title")} intro={page.title} />
      {notice === "cancelled" && <FocusedNotice key={page.sent.length}>{t("cancelled")}</FocusedNotice>}
      <p className="text-muted">{page.visibility === "secret" ? t("introSecret", { names }) : t("introOpen")}</p>
      {nobodyLeft && <p>{t("nobodyLeft")}</p>}
      <InviteToEventForm
        action={inviteToEventAction}
        locale={locale}
        eventId={id}
        groups={page.groups}
        friends={page.friends}
        friendsOfFriends={page.friendsOfFriends.map(person => ({
          id: person.id,
          name: person.name,
          hint: t("friendOf", {
            names: formatNames(
              locale,
              person.via.map(name => ({ name, isMe: false })),
              "",
            ),
          }),
        }))}
        text={{
          groups: t("groups"),
          friends: t("friends"),
          friendsOfFriends: t("friendsOfFriends"),
          friendsOfFriendsHint: page.visibility === "secret" ? t("friendsOfFriendsSecret") : t("friendsOfFriendsOpen"),
          submit: t("submit"),
          pending: t("pending"),
        }}
      />
      {page.sent.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("sentTitle")}</h2>
          <ul className="flex flex-col gap-2">
            {page.sent.map(invitation => (
              <li
                key={invitation.id}
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
              >
                <span className="min-w-0 wrap-anywhere">
                  {invitation.name}
                  <span className="block text-sm text-muted">{invitation.declined ? t("declined") : t("waiting")}</span>
                </span>
                {!invitation.declined && (
                  <ActionButton
                    action={cancelEventInvitationAction}
                    hidden={{ locale, eventId: id, id: invitation.id }}
                    label={t("cancelLabel", { name: invitation.name })}
                  >
                    {t("cancel")}
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p>
        <Link href={`/events/${id}`} className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
