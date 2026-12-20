import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { signOutAction } from "@/lib/actions";
import ThemeToggle from "@/components/ThemeToggle";
import AdminNav from "@/components/admin/AdminNav";
import { LogOut } from "lucide-react";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/campaigns", label: "Campaigns" },
  { href: "/admin/clips", label: "Clips" },
  { href: "/admin/clippers", label: "Clippers" },
  { href: "/admin/brands", label: "Brands" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/verifications", label: "Verifications" },
  { href: "/admin/payouts", label: "Payouts" },
  { href: "/admin/requests", label: "Requests" },
  { href: "/admin/billing", label: "Billing" },
  { href: "/admin/support", label: "Support" },
  { href: "/admin/audit", label: "Activity" },
  { href: "/admin/funnel", label: "Funnel" },
  { href: "/admin/system", label: "System" },
  { href: "/admin/agents", label: "AI agents" },
];

/**
 * Admin chrome — internal ops tool. Top-tab pattern kept (brief §9.6):
 * monochrome text tabs with an underline on the active one, same type scale
 * and borders as the rest of the product. No glass or motion (see globals.css).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  // Admin = the single authorized Google account only (see lib/admin.ts).
  if (!isAdminUser(user)) redirect("/dashboard");

  return (
    // .admin-shell turns off the ambient animation and live blur (globals.css).
    <div className="admin-shell min-h-screen">
      {/* Solid sticky header: no backdrop blur over scrolling tables. */}
      <header className="sticky top-0 z-40 border-b border-line/10 bg-paper px-3 sm:px-5">
        {/* Phones: badge + actions on top, the tabs on a full-width second
            row (one row left ~140px for 13 tabs). sm+: a single row. */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0 py-1.5 sm:flex-nowrap sm:gap-3">
          <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs sm:text-[11px] font-bold uppercase tracking-wider text-paper">
            Admin
          </span>
          <div className="order-last w-full sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
            <AdminNav items={NAV} />
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            <ThemeToggle />
            <Link href="/" className="hidden text-sm font-medium text-ink-soft hover:text-ink sm:inline">
              Homepage
            </Link>
            <form action={signOutAction}>
              {/* Icon-only on phones so the tab row keeps its width. */}
              <button
                type="submit"
                aria-label="Log out"
                className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full text-sm font-medium text-ink-soft transition-colors hover:text-ink sm:h-auto sm:min-w-0"
              >
                <LogOut size={18} aria-hidden className="sm:hidden" />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
