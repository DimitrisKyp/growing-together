"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { readLocale, requireUser } from "./action-helpers";
import { deliverEventInvitations } from "./event-invitation-delivery";
import { acceptEventInvitation, cancelEventInvitation, declineEventInvitation, getInviterId, inviteToEvent } from "./event-invitations";
import { invitedInput, MAX_INVITED_AT_ONCE } from "./event-rules";
import type { FormState } from "./form-state";
import { blockPerson } from "./friends";
import { countEventInvitation } from "./limits";

const readId = (data: FormData, name: string) => z.uuid().safeParse(data.get(name)).data;

export async function inviteToEventAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "EventInvite" });

  const people = invitedInput.safeParse(data.getAll("people"));
  if (!people.success) return { status: "error", message: t("errorPeople", { max: MAX_INVITED_AT_ONCE }) };
  if (!(await countEventInvitation(user.id)).allowed) return { status: "error", message: t("errorTooMany") };

  const eventId = readId(data, "eventId");
  const invited = eventId ? await inviteToEvent(user.id, eventId, people.data) : null;
  if (!invited) return redirect({ href: "/", locale });
  if (invited.length === 0) return { status: "error", message: t("errorNobody") };
  deliverEventInvitations(invited, user.name);
  refresh();
  return { status: "done", message: t("done", { count: invited.length }) };
}

export async function cancelEventInvitationAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const [eventId, id] = [readId(data, "eventId"), readId(data, "id")];
  if (!eventId || !id) return redirect({ href: "/", locale });
  await cancelEventInvitation(user.id, eventId, id);
  redirect({ href: { pathname: `/events/${eventId}/invite`, query: { notice: "cancelled" } }, locale });
}

export async function acceptEventInvitationAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = readId(data, "id");
  const eventId = id && (await acceptEventInvitation(user.id, id));
  // Back to the invitation, which then says that it is gone.
  redirect({ href: eventId ? `/events/${eventId}` : `/events/invitations/${id ?? "gone"}`, locale });
}

export async function declineEventInvitationAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = readId(data, "id");
  if (id) await declineEventInvitation(user.id, id);
  redirect({ href: `/events/invitations/${id ?? "gone"}`, locale });
}

// People who aren't friends don't appear on the Friends page, so blocking them has to be possible here.
export async function blockEventInviterAction(data: FormData): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = readId(data, "id");
  const inviterId = id && (await getInviterId(user.id, id));
  if (inviterId) await blockPerson(user.id, inviterId);
  redirect({ href: { pathname: "/friends", query: { notice: inviterId ? "blocked" : "gone" } }, locale });
}
