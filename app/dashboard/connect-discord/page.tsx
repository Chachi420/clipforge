import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { afterConnect } from "@/lib/discord/connect-gate";
import ConnectDiscord from "./ConnectDiscord";

export const metadata = { title: "Connect Discord — Wondeed" };

type Param = string | string[] | undefined;
const one = (v: Param) => (Array.isArray(v) ? v[0] : v);

export default async function ConnectDiscordPage({
  searchParams,
}: {
  searchParams: { next?: Param; start?: Param; discord_error?: Param };
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const next = afterConnect(one(searchParams.next));
  const profile = await getDashboardProfile(user);
  if (profile.discord.linked) redirect(next);
  return (
    <ConnectDiscord
      next={next}
      autoStart={one(searchParams.start) === "1"}
      linkError={one(searchParams.discord_error)?.slice(0, 200) ?? null}
    />
  );
}
