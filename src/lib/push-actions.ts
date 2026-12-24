"use server";

// Called from PushSettings, not from a form: turning notifications on needs JavaScript anyway.
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { routing } from "@/i18n/routing";
import { env } from "./env";
import { deleteSubscription, saveSubscription, sendPush } from "./push";
import { subscriptionInput } from "./push-rules";
import { countTestPush } from "./rate-limit";
import { getCurrentUser } from "./session";

export async function savePushAction(subscription: unknown): Promise<boolean> {
  const user = await getCurrentUser();
  const input = subscriptionInput.safeParse(subscription);
  if (!user || !input.success) return false;
  await saveSubscription(user.sessionId, input.data);
  return true;
}

export async function deletePushAction(): Promise<boolean> {
  const user = await getCurrentUser();
  if (user) await deleteSubscription(user.sessionId);
  return true;
}

// Only to the device that asks.
export async function testPushAction(locale: unknown): Promise<"sent" | "failed" | "tooMany"> {
  const user = await getCurrentUser();
  if (!user) return "failed";
  const { allowed } = await countTestPush(db, env.BETTER_AUTH_SECRET, user.id);
  if (!allowed) return "tooMany";
  const language = typeof locale === "string" && hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const t = await getTranslations({ locale: language, namespace: "Push" });
  const message = { title: t("testTitle"), body: t("testBody"), path: `/${language}` };
  return (await sendPush({ sessionId: user.sessionId }, message)) > 0 ? "sent" : "failed";
}
