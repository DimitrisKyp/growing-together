import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionButton } from "@/components/ActionButton";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { FocusedNotice } from "@/components/FocusedNotice";
import { Link, redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { blockAction, cancelInvitationAction, removeFriendAction, resendInvitationAction, unblockAction } from "@/lib/friend-actions";
import { isFriendNotice } from "@/lib/friend-notices";
import { listBlocked, listFriends } from "@/lib/friends";
import { sendInvitation } from "@/lib/invitation-actions";
import { listSentInvitations } from "@/lib/invitations";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/friends">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Friends" });
  return { title: t("title") };
}

export default async function FriendsPage({ params, searchParams }: PageProps<"/[locale]/friends">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Friends");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <Friends locale={locale} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Friends({ locale, searchParams }: { locale: Locale; searchParams: Promise<{ notice?: string | string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });

  const t = await getTranslations({ locale, namespace: "Friends" });
  const format = await getFormatter({ locale });
  const { notice } = await searchParams;
  const [friends, sent, blocked] = await Promise.all([listFriends(user.id), listSentInvitations(user.id), listBlocked(user.id)]);
  const listsVersion = JSON.stringify([friends, sent, blocked]);

  return (
    <>
      {/* The key changes with the lists, so the same notice twice in a row is announced twice. */}
      {isFriendNotice(notice) && <FocusedNotice key={listsVersion}>{t(`notice.${notice}`)}</FocusedNotice>}

      {friends.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {friends.map(friend => (
            <li key={friend.id} className="rounded-lg border border-border bg-surface p-3">
              <Link href={`/friends/${friend.id}`} className="flex min-h-11 items-center font-bold wrap-anywhere text-accent underline">
                {friend.name}
              </Link>
              {/* Closed at first, so nobody loses a friend with one wrong tap. */}
              <details className="mt-1">
                <summary aria-label={t("manageLabel", { name: friend.name })} className="min-h-6 cursor-pointer text-sm text-muted">
                  {t("manage")}
                </summary>
                <p className="mt-2 text-sm text-muted">{t("manageHint")}</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <ActionButton
                    action={removeFriendAction}
                    hidden={{ locale, id: friend.id }}
                    label={t("removeLabel", { name: friend.name })}
                  >
                    {t("remove")}
                  </ActionButton>
                  <ActionButton
                    action={blockAction}
                    hidden={{ locale, id: friend.id }}
                    label={t("blockLabel", { name: friend.name })}
                    danger
                  >
                    {t("block")}
                  </ActionButton>
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{t("none")}</p>
      )}
      <p>
        <Link href="/groups" className="font-bold text-accent underline">
          {t("groupsLink")}
        </Link>
      </p>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("inviteTitle")}</h2>
        <AuthForm
          action={sendInvitation}
          hidden={{ locale }}
          keepAfterDone
          submitLabel={t("inviteSubmit")}
          pendingLabel={t("inviteSending")}
          // "off": the browser would suggest the person's own address.
          fields={[{ name: "email", label: t("email"), type: "email", autoComplete: "off", hint: t("emailHint") }]}
        />
      </section>

      {sent.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("waitingTitle")}</h2>
          <ul className="flex flex-col gap-2">
            {sent.map(invitation => (
              <li key={invitation.id} className="rounded-lg border border-border bg-surface p-3 wrap-anywhere">
                {invitation.email}
                <span className="block text-sm text-muted">
                  {t("expires", { date: format.dateTime(invitation.expiresAt, { day: "numeric", month: "long" }) })}
                </span>
                <div className="mt-3 flex flex-wrap gap-3">
                  <ActionButton
                    action={resendInvitationAction}
                    hidden={{ locale, id: invitation.id }}
                    label={t("resendLabel", { email: invitation.email })}
                  >
                    {t("resend")}
                  </ActionButton>
                  <ActionButton
                    action={cancelInvitationAction}
                    hidden={{ locale, id: invitation.id }}
                    label={t("cancelLabel", { email: invitation.email })}
                  >
                    {t("cancel")}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {blocked.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("blockedTitle")}</h2>
          <ul className="flex flex-col gap-2">
            {blocked.map(person => (
              <li
                key={person.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 wrap-anywhere"
              >
                {person.name}
                <ActionButton action={unblockAction} hidden={{ locale, id: person.id }} label={t("unblockLabel", { name: person.name })}>
                  {t("unblock")}
                </ActionButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
