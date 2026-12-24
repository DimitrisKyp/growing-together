import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeading } from "@/components/AuthHeading";
import { FocusedNotice } from "@/components/FocusedNotice";
import { Link, redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { createGroupAction } from "@/lib/group-actions";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/group-rules";
import { listGroups } from "@/lib/groups";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Groups" });
  return { title: t("title") };
}

export default async function GroupsPage({ params, searchParams }: PageProps<"/[locale]/groups">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Groups");

  return (
    <>
      <AuthHeading title={t("title")} intro={t("intro")} />
      <Suspense>
        <Groups locale={locale} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Groups({ locale, searchParams }: { locale: Locale; searchParams: Promise<{ notice?: string | string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });
  if (!(await getMyProfile())) return redirect({ href: "/welcome", locale });

  const { notice } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Groups" });
  const groups = await listGroups(user.id);

  return (
    <>
      {(notice === "deleted" || notice === "gone") && <FocusedNotice>{t(`notice.${notice}`)}</FocusedNotice>}

      {groups.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {groups.map(group => (
            <li key={group.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
              <Link
                href={`/groups/${group.id}`}
                className="flex min-h-11 min-w-0 items-center font-bold wrap-anywhere text-accent underline"
              >
                {group.name}
              </Link>
              <span className="shrink-0 text-sm text-muted">{t("members", { count: group.members })}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{t("none")}</p>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("newTitle")}</h2>
        <AuthForm
          action={createGroupAction}
          hidden={{ locale }}
          submitLabel={t("create")}
          pendingLabel={t("creating")}
          fields={[
            { name: "name", label: t("name"), type: "text", autoComplete: "off", maxLength: GROUP_NAME_MAX_LENGTH, hint: t("nameHint") },
          ]}
        />
      </section>
      <p>
        <Link href="/friends" className="font-bold text-accent underline">
          {t("backToFriends")}
        </Link>
      </p>
    </>
  );
}
