// What people can choose about their reminders. No server code here, so it can be tested and shared.
import { z } from "zod";

// How many days before a date.
export const DAYS_BEFORE_CHOICES = [0, 1, 3, 7, 14] as const;
// "push" falls back to email for people without a device that takes notifications.
export const REMINDER_CHANNELS = ["push", "email"] as const;

export const DEFAULT_PREFERENCES = { daysBefore: [0, 7] as number[], channel: "push", paused: false } as const;

// Reminders go out in the daytime where the person lives. The job runs every hour, so a run that was missed at 9 is
// made up for later, but not at night.
export const FIRST_HOUR = 9;
export const LAST_HOUR = 20;

const daysBefore = z.array(z.string()).transform(values => DAYS_BEFORE_CHOICES.filter(day => values.includes(String(day))));

export const preferencesInput = z
  .object({
    daysBefore,
    channel: z.enum(REMINDER_CHANNELS),
    paused: z.boolean(),
    mutedFriends: z.array(z.uuid()).max(1000),
  })
  // No days would mean no reminders without saying so. Whoever wants that pauses them.
  .refine(({ daysBefore, paused }) => paused || daysBefore.length > 0, { path: ["daysBefore"] });
export type PreferencesInput = z.output<typeof preferencesInput>;

export function readPreferencesForm(data: FormData) {
  return {
    daysBefore: data.getAll("daysBefore"),
    channel: data.get("channel"),
    paused: data.get("paused") === "on",
    mutedFriends: data.getAll("mutedFriends"),
  };
}
