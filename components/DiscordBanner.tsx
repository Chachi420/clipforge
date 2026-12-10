"use client";

import { usePathname } from "next/navigation";
import DiscordConnectCard from "@/components/DiscordConnectCard";

/** Dashboard-wide "link Discord" banner. Hidden on Settings, which shows the
 *  full Discord card itself (the target of /dashboard/settings#discord links). */
export default function DiscordBanner(props: { linked: boolean; inGuild: boolean; username: string | null }) {
  const pathname = usePathname();
  if (pathname.startsWith("/dashboard/settings")) return null;
  return (
    <div className="p-4 sm:px-8 sm:py-6">
      <DiscordConnectCard compact {...props} />
    </div>
  );
}
