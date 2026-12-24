import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { profiles, users } from "@/db/schema";
import { getCurrentUser } from "./session";

export type Profile = Omit<typeof profiles.$inferSelect, "userId" | "createdAt" | "updatedAt">;

// Takes no user id on purpose: it can only ever return the profile of whoever is asking. Null means signed out, or
// onboarding isn't finished. Like getCurrentUser, it must sit inside <Suspense>.
export const getMyProfile = cache(async (): Promise<Profile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const { birthDay, birthMonth, birthYear, showBirthYear, hiddenFromFriendLists, language, timeZone, theme, roastLevel } = profiles;
  const [profile] = await db
    .select({ birthDay, birthMonth, birthYear, showBirthYear, hiddenFromFriendLists, language, timeZone, theme, roastLevel })
    .from(profiles)
    .where(eq(profiles.userId, user.id));
  return profile ?? null;
});

// The name lives in users; both are saved, or neither.
export async function saveProfile(
  userId: string,
  name: string,
  profile: Partial<Profile> & Pick<Profile, "birthDay" | "birthMonth" | "birthYear" | "roastLevel" | "language">,
) {
  await db.transaction(async tx => {
    await tx.update(users).set({ name }).where(eq(users.id, userId));
    await tx
      .insert(profiles)
      .values({ userId, ...profile })
      .onConflictDoUpdate({ target: profiles.userId, set: profile });
  });
}
