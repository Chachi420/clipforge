import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardChrome";
import { isAdminUser } from "@/lib/admin";
import { getSessionUser } from "@/lib/auth";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { SKIP_COOKIE, connectRedirect } from "@/lib/discord/connect-gate";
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
  // Not for admins (they're on their way to /admin), and not when a server
  // action re-renders this layout: that would pull someone off their task.
  const request = headers();
  const connect = user && !isAdminUser(user) && !request.has("next-action") && connectRedirect({
    role: profile.role,
    linked: profile.discord.linked,
    skipped: cookies().has(SKIP_COOKIE),
    pathname: request.get("x-pathname"),
    search: request.get("x-search") ?? "",
  });
  if (connect) redirect(connect);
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
