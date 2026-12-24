// What a valid profile is. No server code here, so it can be tested and shared.
import { z } from "zod";
import { routing } from "@/i18n/routing";
import { NAME_MAX_LENGTH } from "./auth-rules";
import { THEME_CHOICES } from "./theme";
import { DEFAULT_TIME_ZONE, isTimeZone } from "./time-zone";

// How much the app may tease this person.
export const ROAST_LEVELS = ["off", "mild", "spicy"] as const;
export type RoastLevel = (typeof ROAST_LEVELS)[number];

const MAX_AGE = 120;

// Without a year, 29 February is valid: 2000 was a leap year.
export function isRealBirthday(day: number, month: number, year: number | null, today = new Date()): boolean {
  const date = new Date(Date.UTC(year ?? 2000, month - 1, day));
  // JavaScript turns 31 April into 1 May, so an impossible date comes back different.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  return year === null || (date <= today && year >= today.getUTCFullYear() - MAX_AGE);
}

// Forms send text. An empty year means "not telling".
const wholeNumber = z.string().trim().regex(/^\d+$/).transform(Number);
const optionalYear = z
  .string()
  .trim()
  .regex(/^(\d{4})?$/)
  .transform(value => (value ? Number(value) : null));

const birthday = z
  .object({ day: wholeNumber, month: wholeNumber, year: optionalYear })
  .refine(({ day, month, year }) => isRealBirthday(day, month, year));

const essentials = { name: z.string().trim().min(1).max(NAME_MAX_LENGTH), birthday, roastLevel: z.enum(ROAST_LEVELS) };

const timeZone = z.string().max(64).refine(isTimeZone);

// Onboarding takes the time zone from the browser. Nobody chose it, so a strange one is no reason to stop them.
export const onboardingInput = z.object({ ...essentials, timeZone: timeZone.catch(DEFAULT_TIME_ZONE) });
export const profileInput = z.object({
  ...essentials,
  showBirthYear: z.boolean(),
  hiddenFromFriendLists: z.boolean(),
  language: z.enum(routing.locales),
  timeZone,
  theme: z.enum(THEME_CHOICES),
});

// The browser leaves an unticked checkbox out of the form.
export function readProfileForm(data: FormData) {
  return {
    name: data.get("name"),
    birthday: { day: data.get("birthDay"), month: data.get("birthMonth"), year: data.get("birthYear") },
    showBirthYear: data.get("showBirthYear") === "on",
    hiddenFromFriendLists: data.get("hiddenFromFriendLists") === "on",
    language: data.get("language"),
    timeZone: data.get("timeZone"),
    theme: data.get("theme"),
    roastLevel: data.get("roastLevel"),
  };
}
