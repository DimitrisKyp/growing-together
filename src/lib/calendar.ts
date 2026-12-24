// Arithmetic with days that come back every year. No clock and no database, so every case can be tested.

export type Day = { year: number; month: number; day: number };

// Which day it is somewhere. The server's own clock is in UTC, where Greece's new day starts 2 or 3 hours late.
export function dayIn(timeZone: string, now: Date): Day {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const read = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Counted in UTC, where every day has 24 hours. In local time, the days when the clocks change don't.
const dayNumber = ({ year, month, day }: Day) => Date.UTC(year, month - 1, day) / DAY_MS;
const isLeapYear = (year: number) => dayNumber({ year, month: 3, day: 1 }) - dayNumber({ year, month: 2, day: 28 }) === 2;

// 29 February is celebrated on the 28th in years that don't have it, so it stays in its own month.
const inYear = (day: number, month: number, year: number): Day => ({
  year,
  month,
  day: month === 2 && day === 29 && !isLeapYear(year) ? 28 : day,
});

export function nextOccurrence(day: number, month: number, today: Day): { date: Day; daysAway: number } {
  const thisYear = inYear(day, month, today.year);
  const date = dayNumber(thisYear) >= dayNumber(today) ? thisYear : inYear(day, month, today.year + 1);
  return { date, daysAway: dayNumber(date) - dayNumber(today) };
}
