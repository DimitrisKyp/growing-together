"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import type { FormState } from "./form-state";
import { GROUP_NAME_MAX_LENGTH, groupInput, MAX_GROUPS, newGroupInput } from "./group-rules";
import { createGroup, deleteGroup, saveGroup } from "./groups";

export async function createGroupAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "Groups" });
  const values = { name: String(data.get("name") ?? "") };

  const input = newGroupInput.safeParse({ name: data.get("name") });
  if (!input.success) return { status: "error", fieldErrors: { name: t("errorName", { max: GROUP_NAME_MAX_LENGTH }) }, values };
  const id = await createGroup(user.id, input.data.name);
  if (!id) return { status: "error", message: t("errorTooMany", { max: MAX_GROUPS }), values };
  return redirect({ href: `/groups/${id}`, locale });
}

export async function saveGroupAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "Groups" });

  const input = groupInput.safeParse({ name: data.get("name"), members: data.getAll("members") });
  if (!input.success) {
    const nameIsWrong = input.error.issues.some(issue => issue.path[0] === "name");
    return {
      status: "error",
      message: nameIsWrong ? undefined : t("errorGeneric"),
      fieldErrors: nameIsWrong ? { name: t("errorName", { max: GROUP_NAME_MAX_LENGTH }) } : undefined,
      values: { name: String(data.get("name") ?? ""), members: data.getAll("members").join() },
    };
  }

  const id = z.uuid().safeParse(data.get("id"));
  const saved = id.success && (await saveGroup(user.id, id.data, input.data.name, input.data.members));
  if (!saved) return redirect({ href: { pathname: "/groups", query: { notice: "gone" } }, locale });
  refresh();
  return { status: "done", message: t("saved") };
}

export async function deleteGroupAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = z.uuid().safeParse(data.get("id"));
  if (id.success) await deleteGroup(user.id, id.data);
  redirect({ href: { pathname: "/groups", query: { notice: "deleted" } }, locale });
}
