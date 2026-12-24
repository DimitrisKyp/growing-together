import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AuthHeading } from "@/components/AuthHeading";
import { Link, redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { formatDay } from "@/lib/format-day";
import { getFriendDetails } from "@/lib/friends";
import { getCurrentUser } from "@/lib/session";

type Params = PageProps<"/[locale]/friends/[id]">["params"];

// The friend's name stays out of the title: it would need the same permission check again.
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Friend" });
  return { title: t("title") };
}

// The id is unknown when the app is built, so everything that needs `params` waits inside <Suspense>.
export default function FriendPage({ params }: PageProps<"/[locale]/friends/[id]">) {
  return (
    <Suspense>
      <Friend params={params} />
    </Suspense>
  );
}

async function Friend({ params }: { params: Params }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/sign-in", locale });

  // One answer for "not your friend" and "doesn't exist", so ids can't be tried out.
  const friend = z.uuid().safeParse(id).success ? await getFriendDetails(user.id, id) : null;
  if (!friend) notFound();

  const t = await getTranslations({ locale, namespace: "Friend" });
  const { birthday } = friend;
  const birthdayText = birthday && formatDay(locale, birthday, birthday.year !== null);

  return (
    <>
      <AuthHeading title={friend.name} intro={birthdayText ? t("birthday", { date: birthdayText }) : t("noBirthday")} />
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{t("friendsTitle")}</h2>
        {friend.friends.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {friend.friends.map((name, index) => (
              <li key={index} className="rounded-lg border border-border bg-surface p-3 wrap-anywhere">
                {name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t("noFriends")}</p>
        )}
        <p className="text-sm text-muted">
          {t("hint")}{" "}
          <Link href="/profile" className="text-accent underline">
            {t("hintLink")}
          </Link>
        </p>
      </section>
      <p>
        <Link href="/friends" className="font-bold text-accent underline">
          {t("back")}
        </Link>
      </p>
    </>
  );
}
