import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardChrome";
import { getSessionUser } from "@/lib/auth";
import { getProfile, isLive } from "@/lib/db";
import { getUserRole } from "@/lib/brand-db";
import { profile as mockProfile } from "@/lib/mock";
import DiscordConnectCard from "@/components/DiscordConnectCard";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let profile = mockProfile;
  if (isLive()) {
    // Cached: the page's own getSessionUser() call reuses this result.
    const user = await getSessionUser();
    if (!user) redirect("/login");
    // Role check and profile load are independent: start both at once.
    const profilePromise = getProfile(user.id);
    // If the role check redirects first, don't leave a rejection unhandled.
    profilePromise.catch(() => {});
    // One role per account: brand-role users belong on the brand side.
    try {
      const role = await Promise.race([
        getUserRole(user.id),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error("role timeout")), 5000)
        ),
      ]);
      if (role === "brand") redirect("/brand");
    } catch (e) {
      if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) throw e;
      // Role check failed — let the page load; don't block on infra hiccups.
    }
    const p = await profilePromise;
    if (p) {
      profile = p;
    } else {
      // Profile trigger hasn't run yet — synthesize from the auth user.
      profile = {
        ...mockProfile,
        id: user.id,
        email: user.email ?? "",
        displayName:
          (user.user_metadata?.full_name as string) ||
          (user.user_metadata?.name as string) ||
          (user.email ?? "Clipper").split("@")[0],
        avatarUrl: (user.user_metadata?.avatar_url as string) ?? "",
        clipsSubmitted: 0,
      };
    }
  }
  // Show the Discord banner until the account is linked AND in the server;
  // once both are done it disappears. Same rule in demo mode.
  const needsDiscord = !profile.discordId || !profile.discordInGuild;
  return (
    <DashboardShell
      profile={{
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      }}
    >
      {needsDiscord && (
        <div className="p-4 sm:px-8 sm:py-6">
          <DiscordConnectCard
            compact
            linked={Boolean(profile.discordId)}
            inGuild={Boolean(profile.discordInGuild)}
            username={profile.discordUsername ?? null}
          />
        </div>
      )}
      {children}
    </DashboardShell>
  );
}
