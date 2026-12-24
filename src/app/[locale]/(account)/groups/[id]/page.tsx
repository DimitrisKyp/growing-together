import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/ActionButton";
import { AuthHeading } from "@/components/AuthHeading";
import { GroupForm } from "@/components/GroupForm";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { deleteGroupAction, saveGroupAction } from "@/lib/group-actions";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/group-rules";
import { getGroup } from "@/lib/groups";
import { getCurrentUser } from "@/lib/session";

type Params = PageProps<"/[locale]/groups/[id]">["params"];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Groups" });
  return { title: t("groupTitle") };
}

// The id is unknown when the app is built, so everything that needs `params` waits inside <Suspense>.
export default function GroupPage({ params }: PageProps<"/[locale]/groups/[id]">) {
  return (
    <Suspense>
      <Group params={params} />
    </Suspense>
  );
}

async function Group({ params }: { params: Params }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });

  // One answer for "not yours" and "doesn't exist".
  const group = z.uuid().safeParse(id).success ? await getGroup(user.id, id) : null;
  if (!group) notFound();

  const t = await getTranslations({ locale, namespace: "Groups" });
  return (
    <>
      <AuthHeading title={group.name} intro={t("groupIntro")} />
      <GroupForm
        action={saveGroupAction}
        locale={locale}
        id={id}
        name={group.name}
        nameMaxLength={GROUP_NAME_MAX_LENGTH}
        people={group.people}
        text={{ name: t("name"), members: t("whoIsIn"), noFriends: t("noFriends"), submit: t("save"), pending: t("saving") }}
      />
      {/* Closed at first, so nobody deletes a group with one wrong tap. */}
      <details>
        <summary className="min-h-6 cursor-pointer text-sm text-muted">{t("delete")}</summary>
        <p className="mt-2 mb-3 text-sm text-muted">{t("deleteHint")}</p>
        <ActionButton action={deleteGroupAction} hidden={{ locale, id }} danger>
          {t("deleteConfirm")}
        </ActionButton>
      </details>
      <p>
        <Link href="/groups" className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
