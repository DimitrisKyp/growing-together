// What a valid event is. No server code here, so it can be tested and shared.
import { z } from "zod";
import { daysBetween, parseDay, type Day } from "./calendar";

export const OCCASIONS = ["birthday", "name_day", "anniversary", "graduation", "other"] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const EVENT_VISIBILITIES = ["secret", "open"] as const;

export const EVENT_TITLE_MAX_LENGTH = 80;
export const MAX_CELEBRANTS = 10;
// How many events one person can be planning.
export const MAX_ACTIVE_EVENTS = 30;
const MAX_DAYS_AHEAD = 2 * 366;

export const eventDay = (today: Day) =>
  z.string().refine(value => {
    const day = parseDay(value);
    const daysAway = day && daysBetween(today, day);
    return daysAway !== null && daysAway >= 0 && daysAway <= MAX_DAYS_AHEAD;
  });

export function eventInput(userId: string, today: Day) {
  return (
    z
      .object({
        title: z.string().trim().min(1).max(EVENT_TITLE_MAX_LENGTH),
        occasion: z.enum(OCCASIONS),
        celebrants: z
          .array(z.uuid())
          .transform(ids => [...new Set(ids)])
          .refine(ids => ids.length >= 1 && ids.length <= MAX_CELEBRANTS),
        visibility: z.enum(EVENT_VISIBILITIES),
        day: eventDay(today),
      })
      // Nobody can keep a secret from themselves.
      .refine(({ visibility, celebrants }) => visibility === "open" || !celebrants.includes(userId), { path: ["visibility"] })
  );
}
export type NewEvent = z.output<ReturnType<typeof eventInput>>;

export const MAX_INVITED_AT_ONCE = 50;
export const invitedInput = z.array(z.uuid()).min(1).max(MAX_INVITED_AT_ONCE);

export const RSVPS = ["going", "maybe", "not_going"] as const;
export type Rsvp = (typeof RSVPS)[number];

export const NOTICE_KINDS = ["made_admin", "postponed", "cancelled", "completed", "revealed", "overdue"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
// What the Manage page can say after a button was pressed, as ?notice=... in its address.
export const MANAGE_NOTICES = ["adminAdded", "adminRemoved", "lastAdmin", "removed", "dayChanged", "tooMany"] as const;
export type ManageNotice = (typeof MANAGE_NOTICES)[number];

export const TASK_TITLE_MAX_LENGTH = 120;
export const MAX_TASKS = 100;
export const taskTitleInput = z.string().trim().min(1).max(TASK_TITLE_MAX_LENGTH);

export function readEventForm(data: FormData) {
  return {
    title: data.get("title"),
    occasion: data.get("occasion"),
    celebrants: data.getAll("celebrants"),
    visibility: data.get("visibility"),
    day: data.get("day"),
  };
}
