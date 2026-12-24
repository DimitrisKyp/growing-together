import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getMyProfile } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";
import { ApplyProfileTheme } from "./ApplyProfileTheme";

// Sends people who are signed in but haven't finished onboarding to /welcome. It reads the session, so it goes
// inside <Suspense>. It is only a convenience: whatever needs a profile must check for one itself.
export async function ProfileGate({ locale }: { locale: Locale }) {
  if (!(await getCurrentUser())) return null;
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });
  return <ApplyProfileTheme theme={profile.theme} />;
}
