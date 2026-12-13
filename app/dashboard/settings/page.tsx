import { redirect } from "next/navigation";
import SettingsView from "@/components/SettingsView";
import { getClipActivity, getProfile } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { profile as mockProfile } from "@/lib/mock";

export default async function SettingsRoute({
  searchParams,
}: {
  searchParams: { discord_error?: string | string[] };
}) {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/login");
  const [profile, activity] = await Promise.all([
    getProfile(user.id),
    getClipActivity(user.id),
  ]);
  // Set by /auth/callback when Link Discord fails. Rendered as text only.
  const raw = searchParams.discord_error;
  const discordError = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 200) ?? null;
  return (
    <SettingsView
      profile={
        profile ?? { ...mockProfile, id: user.id, email: user.email ?? "" }
      }
      activity={activity.counts}
      discordError={discordError}
    />
  );
}
