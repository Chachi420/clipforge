"use client";

import { usePathname } from "next/navigation";
import DiscordConnectCard from "@/components/DiscordConnectCard";

type Props = {
  linked: boolean;
  inGuild: boolean;
  username: string | null;
};

/** Dashboard-wide "link Discord" banner. Hidden on Settings, which shows the
 *  full Discord card itself (the target of /dashboard/settings#discord links). */
export default function DiscordBanner({ linked, inGuild, username }: Props) {
  const pathname = usePathname();
  if (pathname.startsWith("/dashboard/settings")) return null;
  return (
    <div className="p-4 sm:px-8 sm:py-6">
      <DiscordConnectCard compact linked={linked} inGuild={inGuild} username={username} />
    </div>
  );
}
