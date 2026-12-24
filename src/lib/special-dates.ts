import "server-only";
import { and, count, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { friendships, profiles, specialDates, users } from "@/db/schema";
import { dayIn, nextOccurrence, type Day, type Yearly } from "./calendar";
import { MAX_SPECIAL_DATES, type NewDate, type SpecialDateKind } from "./date-rules";

// The database allows a feast, or a day and a month. TypeScript can't know that, so this turns a row into one of the two.
function whenOf({ id, feast, day, month }: Pick<typeof specialDates.$inferSelect, "id" | "feast" | "day" | "month">): Yearly {
  if (feast) return { feast };
  if (day === null || month === null) throw new Error(`Special date ${id} has no day`);
  return { day, month };
}

export async function listMyDates(userId: string, timeZone: string, now = new Date()) {
  const { id, kind, title, feast, day, month, createdAt } = specialDates;
  const rows = await db
    .select({ id, kind, title, feast, day, month })
    .from(specialDates)
    .where(eq(specialDates.userId, userId))
    .orderBy(month, day, createdAt);
  const today = dayIn(timeZone, now);
  return rows.map(row => {
    const when = whenOf(row);
    return { id: row.id, kind: row.kind, title: row.title, when, next: nextOccurrence(when, today).date };
  });
}

export async function addMyDate(userId: string, date: NewDate) {
  const [existing] = await db.select({ total: count() }).from(specialDates).where(eq(specialDates.userId, userId));
  if (existing.total >= MAX_SPECIAL_DATES) return "too-many" as const;
  // The database allows one name day per person.
  const added = await db
    .insert(specialDates)
    .values({ userId, ...date })
    .onConflictDoNothing()
    .returning({ id: specialDates.id });
  return added.length > 0 ? ("added" as const) : ("has-name-day" as const);
}

export async function deleteMyDate(userId: string, id: string) {
  await db.delete(specialDates).where(and(eq(specialDates.id, id), eq(specialDates.userId, userId)));
}

export type UpcomingDate = {
  key: string;
  // Null for the viewer's own dates.
  friend: { id: string; name: string } | null;
  kind: "birthday" | SpecialDateKind;
  title: string | null;
  date: Day;
  daysAway: number;
  // Only on birthdays, and only when they show their birth year.
  turns: number | null;
};

// The viewer's dates and their friends', nearest first.
export async function listUpcoming(userId: string, timeZone: string, now = new Date()): Promise<UpcomingDate[]> {
  const today = dayIn(timeZone, now);
  const people = await db
    .select({
      id: users.id,
      name: users.name,
      day: profiles.birthDay,
      month: profiles.birthMonth,
      year: profiles.birthYear,
      showYear: profiles.showBirthYear,
    })
    .from(users)
    // An inner join: without a profile there is no birthday yet, and no way to add other dates.
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(
      or(
        eq(users.id, userId),
        inArray(users.id, db.select({ id: friendships.userB }).from(friendships).where(eq(friendships.userA, userId))),
        inArray(users.id, db.select({ id: friendships.userA }).from(friendships).where(eq(friendships.userB, userId))),
      ),
    );
  if (people.length === 0) return [];
  const others = await db
    .select()
    .from(specialDates)
    .where(
      inArray(
        specialDates.userId,
        people.map(person => person.id),
      ),
    );

  const friendOf = (person: { id: string; name: string }) => (person.id === userId ? null : { id: person.id, name: person.name });
  const byId = new Map(people.map(person => [person.id, person]));

  const birthdays = people.map((person): UpcomingDate => {
    const next = nextOccurrence({ day: person.day, month: person.month }, today);
    const yearVisible = person.showYear || person.id === userId;
    return {
      key: `birthday-${person.id}`,
      friend: friendOf(person),
      kind: "birthday",
      title: null,
      ...next,
      turns: person.year !== null && yearVisible ? next.date.year - person.year : null,
    };
  });
  const rest = others.flatMap((date): UpcomingDate[] => {
    const person = byId.get(date.userId);
    if (!person) return [];
    return [
      {
        key: date.id,
        friend: friendOf(person),
        kind: date.kind,
        title: date.title,
        ...nextOccurrence(whenOf(date), today),
        turns: null,
      },
    ];
  });
  return [...birthdays, ...rest].sort((a, b) => a.daysAway - b.daysAway || a.key.localeCompare(b.key));
}
