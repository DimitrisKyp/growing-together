// What a valid special date is. No server code here, so it can be tested and shared.
import { z } from "zod";
import { FEASTS } from "./easter";

export const SPECIAL_DATE_KINDS = ["name_day", "custom"] as const;
export type SpecialDateKind = (typeof SPECIAL_DATE_KINDS)[number];

export const DATE_TITLE_MAX_LENGTH = 60;
export const MAX_SPECIAL_DATES = 10;

const wholeNumber = z.string().trim().regex(/^\d+$/).transform(Number);
const when = z
  .object({ day: wholeNumber, month: wholeNumber })
  // The year 2000 had a 29 February. JavaScript turns 31 April into 1 May, so an impossible day comes back different.
  .refine(({ day, month }) => {
    const date = new Date(Date.UTC(2000, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  });

// The form's three choices. The result is what the database stores, where both kinds of name day are a "name_day".
export const specialDateInput = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("name_day"), when }),
    z.object({ kind: z.literal("moving"), feast: z.enum(FEASTS) }),
    z.object({ kind: z.literal("custom"), when, title: z.string().trim().min(1).max(DATE_TITLE_MAX_LENGTH) }),
  ])
  .transform(input => {
    if (input.kind === "moving") return { kind: "name_day" as const, title: null, feast: input.feast, day: null, month: null };
    return { kind: input.kind, title: input.kind === "custom" ? input.title : null, feast: null, ...input.when };
  });
export type NewDate = z.output<typeof specialDateInput>;

export function readDateForm(data: FormData) {
  return {
    kind: data.get("kind"),
    title: data.get("title"),
    feast: data.get("feast"),
    when: { day: data.get("day"), month: data.get("month") },
  };
}
