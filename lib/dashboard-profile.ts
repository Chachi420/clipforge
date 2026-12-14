import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { getProfileRow, isLive } from "./db";
import { profile as demo } from "./mock";

export type DashboardProfile = {
  displayName: string;
  avatarUrl: string;
  /** Null when the profile couldn't be read. */
  role: string | null;
  discord: { linked: boolean; inGuild: boolean };
};

/**
 * Who the dashboard is for: shared by the layout (side nav, header) and the
 * home page, so the two always agree. Pass getSessionUser()'s result.
 *
 * When the profile can't be read (or a brand-new account's isn't there yet)
 * the name comes from the sign-in, and Discord counts as done: asking someone
 * to link an account they already linked is worse than one page without the
 * button, and uploading still checks (lib/discord/link.ts ensureCanPost).
 */
export const getDashboardProfile = cache(async (user: User | null): Promise<DashboardProfile> => {
  const p = isLive() ? user && (await getProfileRow(user.id)) : demo;
  if (p) {
    return {
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      role: p.role,
      discord: { linked: Boolean(p.discordId), inGuild: Boolean(p.discordInGuild) },
    };
  }
  const meta = user?.user_metadata ?? {};
  return {
    displayName: meta.full_name || meta.name || (user?.email ?? "Clipper").split("@")[0],
    avatarUrl: meta.avatar_url ?? "",
    role: null,
    discord: { linked: true, inGuild: true },
  };
});
