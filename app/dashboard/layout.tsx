import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardChrome";
import { getSessionUser } from "@/lib/auth";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { isLive } from "@/lib/db";
import { getUserRole } from "@/lib/brand-db";
import { getPayoutDestination } from "@/lib/clipper-money";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // All three reads are cached: the home page reuses the results.
  const user = await getSessionUser();
  if (isLive() && !user) redirect("/login");
  // Start these now, so they run alongside the role check.
  const profilePromise = getDashboardProfile(user);
  // If the role check redirects first, don't leave a rejection unhandled.
  profilePromise.catch(() => {});
  const destinationPromise = getPayoutDestination(); // never rejects
  if (user) {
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
  }
  const [profile, destination] = await Promise.all([profilePromise, destinationPromise]);
  return (
    <DashboardShell
      profile={{
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      }}
      discord={profile.discord}
      needsPayoutMethod={destination === "none"}
    >
      {children}
    </DashboardShell>
  );
}
