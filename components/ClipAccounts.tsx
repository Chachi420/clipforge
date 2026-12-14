import WarmLink from "@/components/WarmLink";
import { BadgeCheck } from "lucide-react";
import { Card, PlatformDot } from "@/components/ui";
import { PLATFORM_LABELS, type SocialAccount } from "@/lib/types";
import { formatCompact } from "@/lib/format";

const linkCls = "glass-btn inline-flex min-h-[44px] shrink-0 items-center justify-center px-5 py-2.5 text-sm font-semibold";

function accountState(a: SocialAccount): string {
  if (a.verified) return a.followerCount > 0 ? `Verified, ${formatCompact(a.followerCount)} followers` : "Verified";
  return a.approved ? "Approved from a clip" : "Not verified yet";
}

/** The pages a clipper posts from, shown next to their clips. Adding and
 *  verifying stay on /dashboard/accounts. */
export default function ClipAccounts({ accounts }: { accounts: SocialAccount[] | null }) {
  return (
    <section aria-labelledby="accounts-heading">
      <h2 id="accounts-heading" className="display mb-4 text-lg">Your accounts</h2>
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        {!accounts ? (
          <p className="text-sm text-ink-soft">We couldn&apos;t load your accounts. Refresh the page to try again.</p>
        ) : accounts.length === 0 ? (
          <p className="text-sm text-ink-soft">
            No accounts added. You can submit clips without one; some campaigns ask for a verified account.
          </p>
        ) : (
          <ul className="flex min-w-0 flex-wrap gap-x-8 gap-y-3">
            {accounts.map((a) => (
              <li key={a.id} className="flex min-w-0 items-center gap-2.5">
                <PlatformDot platform={a.platform} />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-sm font-semibold text-ink">
                    <span className="truncate">{a.handle}</span>
                    {a.verified && <BadgeCheck size={14} aria-hidden className="shrink-0 text-status-success" />}
                  </span>
                  <span className="block text-xs text-ink-faint">
                    {PLATFORM_LABELS[a.platform]}: {accountState(a)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <WarmLink href="/dashboard/accounts" className={linkCls}>
          {accounts?.length === 0 ? "Add account" : "Manage accounts"}
        </WarmLink>
      </Card>
    </section>
  );
}
