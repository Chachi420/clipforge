import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardChrome";
import { getSessionUser } from "@/lib/auth";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { isLive } from "@/lib/db";
import { getPayoutDestination } from "@/lib/clipper-money";
import { getUnreadNotificationCount } from "./notifications/actions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (isLive() && !user) redirect("/login");
  // The profile and the payout method are cached: the home page reuses them.
  const [profile, destination, count] = await Promise.all([
    getDashboardProfile(user),
    getPayoutDestination(),
    getUnreadNotificationCount().catch((e) => {
      console.error("[dashboard] bell:", e);
      return null;
    }),
  ]);
  // One role per account: brand users belong on the brand side. An unreadable
  // role lets the page load rather than block on a hiccup.
  if (user && profile.role === "brand") redirect("/brand");
  return (
    <DashboardShell
      profile={{
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      }}
      discord={profile.discord}
      needsPayoutMethod={destination === "none"}
      unread={{ count }}
    >
      {children}
    </DashboardShell>
  );
}
