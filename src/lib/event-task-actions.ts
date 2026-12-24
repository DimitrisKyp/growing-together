"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import { MAX_TASKS, RSVPS, TASK_TITLE_MAX_LENGTH, taskTitleInput } from "./event-rules";
import { addTask, claimTask, deleteTask, releaseTask, saveRsvp, saveShowAsContributor, setTaskDone } from "./event-tasks";
import type { FormState } from "./form-state";

// These stay on the page and only refresh its data, so nobody loses their place in a long list.

export async function saveRsvpAction(data: FormData): Promise<void> {
  const user = await requireUser(readLocale(data));
  const input = z.object({ eventId: z.uuid(), rsvp: z.enum(RSVPS) }).safeParse(Object.fromEntries(data));
  if (input.success) await saveRsvp(user.id, input.data.eventId, input.data.rsvp);
  refresh();
}

export async function showAsContributorAction(data: FormData): Promise<void> {
  const user = await requireUser(readLocale(data));
  const eventId = z.uuid().safeParse(data.get("eventId")).data;
  if (eventId) await saveShowAsContributor(user.id, eventId, data.get("show") === "true");
  refresh();
}

export async function addTaskAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "Checklist" });
  const values = { title: String(data.get("title") ?? ""), hide: String(data.get("hide") ?? "") };

  const title = taskTitleInput.safeParse(data.get("title"));
  if (!title.success) return { status: "error", fieldErrors: { title: t("errorTitle", { max: TASK_TITLE_MAX_LENGTH }) }, values };
  const eventId = z.uuid().safeParse(data.get("eventId")).data;
  const result = eventId ? await addTask(user.id, eventId, title.data, data.get("hide") === "on") : "gone";
  if (result === "too-many") return { status: "error", message: t("errorTooMany", { max: MAX_TASKS }), values };
  if (result === "gone") return redirect({ href: "/", locale });
  refresh();
  return { status: "done", message: t("added", { title: title.data }) };
}

async function change(data: FormData, action: (userId: string, eventId: string, taskId: string) => Promise<void>) {
  const user = await requireUser(readLocale(data));
  const input = z.object({ eventId: z.uuid(), id: z.uuid() }).safeParse(Object.fromEntries(data));
  if (input.success) await action(user.id, input.data.eventId, input.data.id);
  return input.data;
}

export async function setTaskDoneAction(data: FormData): Promise<void> {
  await change(data, (...ids) => setTaskDone(...ids, data.get("done") === "true"));
  refresh();
}

export async function claimTaskAction(data: FormData): Promise<void> {
  await change(data, claimTask);
  refresh();
}

export async function releaseTaskAction(data: FormData): Promise<void> {
  await change(data, releaseTask);
  refresh();
}

// The button that was pressed disappears, so this one goes to a notice that takes the focus.
export async function deleteTaskAction(data: FormData): Promise<void> {
  const ids = await change(data, deleteTask);
  redirect({ href: ids ? { pathname: `/events/${ids.eventId}`, query: { deleted: ids.id } } : "/", locale: readLocale(data) });
}
