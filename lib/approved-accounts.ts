import type { Clip, SocialAccount } from "./types";

/**
 * A clipper's Accounts list: the accounts they connected, plus every page an
 * admin approved a clip from. "Approved" is worked out from the approved clips
 * instead of stored, so it holds whichever way the clip was approved (panel,
 * email, Discord) and goes away if that clip is later flagged.
 *
 * Approved is not verified. Approval says the post is fine, not that the
 * clipper owns the page, so only the bio code counts for follower rules.
 */
export function withApprovedPages(
  accounts: SocialAccount[],
  approvedClips: Pick<Clip, "platform" | "accountHandle">[]
): SocialAccount[] {
  const key = (platform: string, handle: string) => `${platform}:${handle.toLowerCase()}`;
  const pages = new Map(
    approvedClips.filter((c) => c.accountHandle).map((c) => [key(c.platform, c.accountHandle), c])
  );
  const connected = new Set(accounts.map((a) => key(a.platform, a.handle)));
  return [
    ...accounts.map((a) => ({ ...a, approved: pages.has(key(a.platform, a.handle)) })),
    ...[...pages].filter(([k]) => !connected.has(k)).map(([k, c]) => ({
      id: k,
      platform: c.platform,
      handle: c.accountHandle.toLowerCase(),
      verified: false,
      approved: true,
      verificationCode: "",
      followerCount: 0,
      verifiedAt: null,
    })),
  ];
}
