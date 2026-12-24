import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { FocusedNotice } from "@/components/FocusedNotice";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { acceptEventInvitationAction, blockEventInviterAction, declineEventInvitationAction } from "@/lib/event-invitation-actions";
import { getReceivedInvitation } from "@/lib/event-invitations";
import { formatDay } from "@/lib/format-day";
import { formatNames } from "@/lib/format-names";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

type Params = PageProps<"/[locale]/events/invitations/[id]">["params"];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "EventInvitation" });
  return { title: t("pageTitle") };
}

export default function EventInvitationPage({ params }: PageProps<"/[locale]/events/invitations/[id]">) {
  return (
    <Suspense>
      <Invitation params={params} />
    </Suspense>
  );
}

async function Invitation({ params }: { params: Params }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });

  const t = await getTranslations({ locale, namespace: "EventInvitation" });
  const event = await getTranslations({ locale, namespace: "Event" });
  const invitation = z.uuid().safeParse(id).success ? await getReceivedInvitation(user.id, id) : null;
  const home = (
    <p>
      <Link href="/" className="font-bold text-accent underline">
        {event("back")}
      </Link>
    </p>
  );
  // Cancelled, already accepted, or somebody else's: one answer for all of them.
  if (!invitation) {
    return (
      <>
        <AuthHeading title={t("goneTitle")} intro={t("goneIntro")} />
        {home}
      </>
    );
  }

  const { inviter } = invitation;
  return (
    <>
      <AuthHeading title={t(invitation.visibility === "secret" ? "secretTitle" : "openTitle", { inviter })} />
      {invitation.declined && <FocusedNotice>{t("declined")}</FocusedNotice>}
      {invitation.visibility === "secret" ? (
        <p className="rounded-2xl border border-border bg-surface p-4">{t("secretText", { inviter })}</p>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-4 wrap-anywhere">
          <p className="text-xl font-bold">{invitation.title}</p>
          <p className="text-muted">
            {event(`occasions.${invitation.occasion}`)} ·{" "}
            {event("for", {
              names: formatNames(
                locale,
                invitation.celebrants.map(name => ({ name, isMe: false })),
                event("you"),
              ),
            })}
          </p>
          {invitation.day && <p className="mt-2 font-bold">{formatDay(locale, invitation.day, true)}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <ActionButton action={acceptEventInvitationAction} hidden={{ locale, id }}>
          {t(invitation.visibility === "secret" ? "acceptSecret" : "accept")}
        </ActionButton>
        {!invitation.declined && (
          <ActionButton action={declineEventInvitationAction} hidden={{ locale, id }}>
            {t("decline")}
          </ActionButton>
        )}
      </div>
      <p className="text-sm text-muted">{t("answerHint")}</p>
      <details>
        <summary className="min-h-6 cursor-pointer text-sm text-muted">{t("block", { inviter })}</summary>
        <p className="mt-2 mb-3 text-sm text-muted">{t("blockHint")}</p>
        <ActionButton action={blockEventInviterAction} hidden={{ locale, id }} danger>
          {t("blockConfirm")}
        </ActionButton>
      </details>
      {home}
    </>
  );
}
