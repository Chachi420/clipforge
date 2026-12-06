import { redirect } from "next/navigation";
import SettingsView from "@/components/SettingsView";
import { getClipActivity, getProfile } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { profile as mockProfile } from "@/lib/mock";
import { listApiKeys } from "@/lib/api-key-actions";

export default async function SettingsRoute() {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/login");
  const [profile, activity, apiKeys] = await Promise.all([
    getProfile(user.id),
    getClipActivity(user.id),
    listApiKeys().catch(() => []),
  ]);
  return (
    <SettingsView
      profile={
        profile ?? { ...mockProfile, id: user.id, email: user.email ?? "" }
      }
      activity={activity.counts}
      apiKeys={apiKeys}
    />
  );
}
