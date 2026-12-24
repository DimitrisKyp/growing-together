// Greek name days that move with Orthodox Easter. No clock and no database, so every year can be tested.
import type { Day } from "./calendar";

const DAY_MS = 24 * 60 * 60 * 1000;

// Meeus's method. It gives a date in the Julian calendar, which the Orthodox church still uses for Easter. The last
// step turns it into ours: 13 days later until 2099, then 14.
function easter(year: number): number {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const calendarGap = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return Date.UTC(year, month - 1, day + calendarGap);
}

// Days from Easter. `notBefore` is the feast's usual day: it only moves when that would fall before Easter is over.
const RULES = {
  theodore: { days: -43 },
  lazarus: { days: -8 },
  palm_sunday: { days: -7 },
  easter: { days: 0 },
  george: { days: 1, notBefore: { month: 4, day: 23 } },
  mark: { days: 2, notBefore: { month: 4, day: 25 } },
  life_giving_spring: { days: 5 },
  thomas: { days: 7 },
} satisfies Record<string, { days: number; notBefore?: { month: number; day: number } }>;

export type Feast = keyof typeof RULES;
export const FEASTS = Object.keys(RULES) as [Feast, ...Feast[]];

export function feastDate(feast: Feast, year: number): Day {
  const rule: { days: number; notBefore?: { month: number; day: number } } = RULES[feast];
  const moved = easter(year) + rule.days * DAY_MS;
  const usual = rule.notBefore ? Date.UTC(year, rule.notBefore.month - 1, rule.notBefore.day) : -Infinity;
  const date = new Date(Math.max(moved, usual));
  return { year, month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}
