import AccountsView from "@/components/AccountsView";
import { getUserSocialAccounts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

// The Verify button's server action runs in this page's function. An Instagram
// bio check waits on an Apify run (up to 4 min, lib/apify.ts).
export const maxDuration = 300;

export default async function AccountsRoute() {
  const user = await getSessionUser().catch(() => null);
  const accounts = await getUserSocialAccounts(user?.id ?? "");
  return <AccountsView initial={accounts} />;
}
