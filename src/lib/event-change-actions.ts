"use server";

import { getTranslations } from "next-intl/server";
import { after } from "next/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import { dayIn } from "./calendar";
import { cancelEvent, changeDay, completeEvent, getManagePage, leaveEvent, makeAdmin, removeAdmin, removePerson } from "./event-changes";
import { deliverNotices, dismissNotices } from "./event-notices";
import { eventDay, type ManageNotice } from "./event-rules";
import type { FormState } from "./form-state";
import { countEventChange } from "./limits";
import { getMyProfile } from "./profile";

// After the response, so nobody waits for the notifications. What fails is sent by the hourly job.
const deliverLater = () =>
  after(async () => {
    try {
      await deliverNotices();
    } catch (error) {
      console.error("Delivering event notices failed", error instanceof Error ? error.message.split("\n")[0] : typeof error);
    }
  });

const readIds = (data: FormData) => z.object({ eventId: z.uuid(), id: z.uuid().optional() }).safeParse(Object.fromEntries(data)).data;

// The buttons on the Manage page. Each goes back to it with a notice, or to the event for somebody who is no longer an admin.
async function manage(data: FormData, run: (userId: string, eventId: string, personId: string) => Promise<ManageNotice | null>) {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const ids = readIds(data);
  if (!ids?.id) return redirect({ href: "/", locale });
  const { eventId, id } = ids;
  const notice = await run(user.id, eventId, id);
  deliverLater();
  if (notice === null || !(await getManagePage(user.id, eventId))) return redirect({ href: `/events/${eventId}`, locale });
  return redirect({ href: { pathname: `/events/${eventId}/manage`, query: { notice } }, locale });
}

export async function makeAdminAction(data: FormData): Promise<void> {
  await manage(data, async (userId, ...ids) => {
    if (!(await countEventChange(userId)).allowed) return "tooMany";
    return (await makeAdmin(userId, ...ids)) && "adminAdded";
  });
}

export async function removeAdminAction(data: FormData): Promise<void> {
  await manage(data, async (...ids) => {
    const result = await removeAdmin(...ids);
    return result === "last-admin" ? "lastAdmin" : result && "adminRemoved";
  });
}

export async function removePersonAction(data: FormData): Promise<void> {
  await manage(data, async (...ids) => (await removePerson(...ids)) && "removed");
}

export async function changeDayAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const profile = await getMyProfile();
  const ids = readIds(data);
  if (!profile || !ids) return redirect({ href: "/", locale });
  const t = await getTranslations({ locale, namespace: "EventManage" });
  const values = { day: String(data.get("day") ?? "") };

  const day = eventDay(dayIn(profile.timeZone, new Date())).safeParse(data.get("day"));
  if (!day.success) return { status: "error", fieldErrors: { day: t("errorDay") }, values };
  if (!(await countEventChange(user.id)).allowed) return { status: "error", message: t("notice.tooMany"), values };
  const result = await changeDay(user.id, ids.eventId, day.data);
  if (result === "same") return { status: "error", fieldErrors: { day: t("errorSameDay") }, values };
  if (!result) return redirect({ href: `/events/${ids.eventId}`, locale });
  deliverLater();
  return redirect({ href: { pathname: `/events/${ids.eventId}/manage`, query: { notice: "dayChanged" } }, locale });
}

export async function completeEventAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const ids = readIds(data);
  if (!ids) return redirect({ href: "/", locale });
  await completeEvent(user.id, ids.eventId);
  deliverLater();
  redirect({ href: `/events/${ids.eventId}`, locale });
}

export async function cancelEventAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const ids = readIds(data);
  if (ids) await cancelEvent(user.id, ids.eventId);
  deliverLater();
  // The home page says that it was cancelled.
  redirect({ href: "/", locale });
}

export async function leaveEventAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const ids = readIds(data);
  if (ids) await leaveEvent(user.id, ids.eventId);
  deliverLater();
  redirect({ href: "/", locale });
}

export async function dismissNoticesAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const ids = z
    .array(z.uuid())
    .max(50)
    .safeParse(String(data.get("ids") ?? "").split(","));
  if (ids.success) await dismissNotices(user.id, ids.data);
  redirect({ href: "/", locale });
}
