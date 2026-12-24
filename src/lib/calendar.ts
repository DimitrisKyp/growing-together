// Arithmetic with days that come back every year. No clock and no database, so every case can be tested.

import { feastDate, type Feast } from "./easter";

export type Day = { year: number; month: number; day: number };
// The same day every year, or a feast that moves with Easter.
export type Yearly = { day: number; month: number } | { feast: Feast };

// Which day it is somewhere. The server's own clock is in UTC, where Greece's new day starts 2 or 3 hours late.
export function dayIn(timeZone: string, now: Date): Day {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const read = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function hourIn(timeZone: string, now: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Counted in UTC, where every day has 24 hours. In local time, the days when the clocks change don't.
const dayNumber = ({ year, month, day }: Day) => Date.UTC(year, month - 1, day) / DAY_MS;
const isLeapYear = (year: number) => dayNumber({ year, month: 3, day: 1 }) - dayNumber({ year, month: 2, day: 28 }) === 2;

// 29 February is celebrated on the 28th in years that don't have it, so it stays in its own month.
function inYear(when: Yearly, year: number): Day {
  if ("feast" in when) return feastDate(when.feast, year);
  const { day, month } = when;
  return { year, month, day: month === 2 && day === 29 && !isLeapYear(year) ? 28 : day };
}

export function nextOccurrence(when: Yearly, today: Day): { date: Day; daysAway: number } {
  const thisYear = inYear(when, today.year);
  const date = dayNumber(thisYear) >= dayNumber(today) ? thisYear : inYear(when, today.year + 1);
  return { date, daysAway: dayNumber(date) - dayNumber(today) };
}
