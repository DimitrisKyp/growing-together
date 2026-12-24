import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { sendInvitation } from "@/lib/invitation-actions";
import { listFriends, listSentInvitations } from "@/lib/invitations";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/friends">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Friends" });
  return { title: t("title") };
}

export default async function FriendsPage({ params }: PageProps<"/[locale]/friends">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Friends");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <Friends locale={locale} />
      </Suspense>
    </>
  );
}

async function Friends({ locale }: { locale: Locale }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });

  const t = await getTranslations({ locale, namespace: "Friends" });
  const format = await getFormatter({ locale });
  const [friends, sent] = await Promise.all([listFriends(user.id), listSentInvitations(user.id)]);

  return (
    <>
      {friends.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {friends.map(friend => (
            <li key={friend.id} className="rounded-lg border border-border bg-surface p-3 font-bold wrap-anywhere">
              {friend.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{t("none")}</p>
      )}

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
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
