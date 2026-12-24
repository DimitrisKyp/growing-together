import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionButton } from "@/components/ActionButton";
import { AuthForm, type Field } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { routing, type Locale } from "@/i18n/routing";
import { signIn, signOut, signUp } from "@/lib/auth-actions";
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-rules";
import { blockInviterAction, declineInvitationAction } from "@/lib/friend-actions";
import { acceptInvitationAction } from "@/lib/invitation-actions";
import { findInvitation } from "@/lib/invitations";
import { getCurrentUser } from "@/lib/session";

type SearchParams = Promise<{ token?: string | string[]; answer?: string | string[] }>;

export async function generateMetadata({ params }: PageProps<"/[locale]/invitation">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Invitation" });
  return { title: t("title"), robots: { index: false } };
}

// Where the link in an invitation email leads.
export default async function InvitationPage({ params, searchParams }: PageProps<"/[locale]/invitation">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <Suspense>
      <Invitation locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function Invitation({ locale, searchParams }: { locale: Locale; searchParams: SearchParams }) {
  const { token, answer } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Invitation" });
  const auth = await getTranslations({ locale, namespace: "Auth" });

  if (answer === "declined") return <AuthHeading title={t("declinedTitle")} intro={t("declined")} />;

  const invitation = typeof token === "string" ? await findInvitation(token) : null;
  // One answer for expired, used and made-up links.
  if (!invitation || typeof token !== "string") return <AuthHeading title={t("invalidTitle")} intro={t("invalid")} />;

  const user = await getCurrentUser();
  const heading = <AuthHeading title={t("heading", { name: invitation.inviterName })} intro={t("intro")} />;
  const hidden = { locale, invitation: token };
  const decline = (
    <ActionButton action={declineInvitationAction} hidden={hidden}>
      {t("decline")}
    </ActionButton>
  );

  if (user && user.email === invitation.email) {
    return (
      <>
        {heading}
        <AuthForm action={acceptInvitationAction} fields={[]} hidden={hidden} submitLabel={t("accept")} pendingLabel={auth("working")} />
        <div className="flex flex-wrap gap-3">
          {decline}
          <ActionButton action={blockInviterAction} hidden={hidden} danger>
            {t("block", { name: invitation.inviterName })}
          </ActionButton>
        </div>
      </>
    );
  }

  if (user) {
    return (
      <>
        {heading}
        <p>{t("otherAccount")}</p>
        <form action={signOut}>
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className="min-h-11 rounded-lg border border-control px-5 font-bold">
            {t("signOut")}
          </button>
        </form>
      </>
    );
  }

  // Fixed, because the invitation works only with this address.
  const email: Field = {
    name: "email",
    label: auth("email"),
    type: "email",
    autoComplete: "email",
    defaultValue: invitation.email,
    readOnly: true,
  };
  return (
    <>
      {heading}
      <GoogleSignIn locale={locale} invitation={token} />
      <AuthForm
        action={signUp}
        hidden={hidden}
        submitLabel={auth("signUpSubmit")}
        pendingLabel={auth("working")}
        fields={[
          { name: "name", label: auth("name"), type: "text", autoComplete: "name", maxLength: NAME_MAX_LENGTH },
          { ...email, hint: t("emailHint") },
          {
            name: "password",
            label: auth("password"),
            type: "password",
            autoComplete: "new-password",
            minLength: PASSWORD_MIN_LENGTH,
            maxLength: PASSWORD_MAX_LENGTH,
            hint: auth("passwordHint", { min: PASSWORD_MIN_LENGTH }),
          },
        ]}
      />
      {/* We don't say whether this address has an account; the person knows. */}
      <details className="rounded-2xl border border-border bg-surface p-5">
        <summary className="min-h-6 cursor-pointer font-bold text-accent">{t("haveAccount")}</summary>
        <div className="mt-4">
          <AuthForm
            action={signIn}
            hidden={hidden}
            submitLabel={auth("signInSubmit")}
            pendingLabel={auth("working")}
            fields={[
              email,
              {
                name: "password",
                label: auth("password"),
                type: "password",
                autoComplete: "current-password",
                maxLength: PASSWORD_MAX_LENGTH,
              },
            ]}
          />
        </div>
      </details>
      {decline}
    </>
  );
}
