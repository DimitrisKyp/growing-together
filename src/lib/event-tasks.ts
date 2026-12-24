import "server-only";
import { and, asc, count, eq, isNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { eventPeople, eventTasks, users } from "@/db/schema";
import { MAX_TASKS, type Rsvp } from "./event-rules";
import { findEvent } from "./events";

// Every function starts with the id of the person who is asking, from their session.

// Whether they're coming. Only for people who take part, and only while the event is being planned.
export async function saveRsvp(userId: string, eventId: string, rsvp: Rsvp) {
  if (!(await findEvent(userId, eventId, "answer"))) return;
  await db
    .update(eventPeople)
    .set({ rsvp })
    .where(and(eq(eventPeople.eventId, eventId), eq(eventPeople.userId, userId)));
}

// Whether their name is on the list for the celebrants and in the history. Not for celebrants, who are always there.
export async function saveShowAsContributor(userId: string, eventId: string, show: boolean) {
  const found = await findEvent(userId, eventId, "answer");
  if (!found || found.viewer.isCelebrant) return;
  await db
    .update(eventPeople)
    .set({ showAsContributor: show })
    .where(and(eq(eventPeople.eventId, eventId), eq(eventPeople.userId, userId)));
}

// ----- The checklist

type FoundEvent = NonNullable<Awaited<ReturnType<typeof findEvent>>>;

// The tasks of this event that this person may know about. Every query below uses it, so a hidden task can't be read,
// changed or deleted by its celebrant, not even by somebody who guessed its id.
const visibleTasks = ({ event, may }: FoundEvent) =>
  and(eq(eventTasks.eventId, event.id), may("viewSurpriseTasks") ? undefined : eq(eventTasks.isSurprise, false));

export async function getChecklist(userId: string, eventId: string) {
  const found = await findEvent(userId, eventId, "viewChecklist");
  if (!found) return null;
  const assignee = alias(users, "assignee");
  const rows = await db
    .select({ task: eventTasks, assignee: assignee.name })
    .from(eventTasks)
    .leftJoin(assignee, eq(assignee.id, eventTasks.assigneeId))
    .where(visibleTasks(found))
    .orderBy(asc(eventTasks.createdAt), asc(eventTasks.id));
  const canChange = found.may("changeChecklist");
  return {
    canChange,
    // In a secret event everything is hidden anyway, so there is nothing to choose.
    canHide: found.event.visibility === "open" && found.may("viewSurpriseTasks"),
    tasks: rows.map(({ task, assignee }) => ({
      id: task.id,
      title: task.title,
      done: task.doneAt !== null,
      isHidden: found.event.visibility === "open" && task.isSurprise,
      assignee: assignee === null ? null : { name: assignee, isMe: task.assigneeId === userId },
      canDelete: canChange && (task.createdBy === userId || found.viewer.role === "admin"),
    })),
  };
}
export type Task = NonNullable<Awaited<ReturnType<typeof getChecklist>>>["tasks"][number];

export async function addTask(userId: string, eventId: string, title: string, hide: boolean): Promise<"added" | "too-many" | "gone"> {
  const found = await findEvent(userId, eventId, "changeChecklist");
  if (!found) return "gone";
  // Also counts hidden tasks. A celebrant could only notice that at the limit, which is far away.
  const [existing] = await db.select({ total: count() }).from(eventTasks).where(eq(eventTasks.eventId, eventId));
  if (existing.total >= MAX_TASKS) return "too-many";
  // A celebrant can't hide a task: it would disappear from their own list too.
  const isSurprise = found.event.visibility === "secret" || (hide && found.may("viewSurpriseTasks"));
  await db.insert(eventTasks).values({ eventId, title, isSurprise, createdBy: userId });
  return "added";
}

async function changeTask(userId: string, eventId: string, taskId: string, set: Partial<typeof eventTasks.$inferInsert>, only?: SQL) {
  const found = await findEvent(userId, eventId, "changeChecklist");
  if (!found) return;
  await db
    .update(eventTasks)
    .set(set)
    .where(and(eq(eventTasks.id, taskId), visibleTasks(found), only));
}

// The wanted state, not "the other one": when two people tick a task at the same moment, it ends up ticked.
export const setTaskDone = (userId: string, eventId: string, taskId: string, done: boolean) =>
  changeTask(userId, eventId, taskId, { doneAt: done ? new Date() : null });

// First come, first served: only a task without somebody can be taken, and only your own can be given back.
export const claimTask = (userId: string, eventId: string, taskId: string) =>
  changeTask(userId, eventId, taskId, { assigneeId: userId }, isNull(eventTasks.assigneeId));
export const releaseTask = (userId: string, eventId: string, taskId: string) =>
  changeTask(userId, eventId, taskId, { assigneeId: null }, eq(eventTasks.assigneeId, userId));

export async function deleteTask(userId: string, eventId: string, taskId: string) {
  const found = await findEvent(userId, eventId, "changeChecklist");
  if (!found) return;
  const isMine = found.viewer.role === "admin" ? undefined : eq(eventTasks.createdBy, userId);
  await db.delete(eventTasks).where(and(eq(eventTasks.id, taskId), visibleTasks(found), isMine));
}
