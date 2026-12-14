import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import Greeting from "./_components/Greeting";
import CampaignGrid from "@/components/CampaignGrid";
import DashboardTour from "@/components/DashboardTour";
import { ClipsUnavailable } from "@/components/EarnedClipTable";
import RecentClips from "@/components/RecentClips";
import RequestPayoutCard from "@/components/RequestPayoutCard";
import UploadClipsButton from "@/components/UploadClipsButton";
import { EmptyState } from "@/components/ui";
import { getOwed, getPayoutDestination } from "@/lib/clipper-money";
import { getDashboardProfile } from "@/lib/dashboard-profile";
import { getFundedBrandIds, readCampaigns, readUserClips, readUserPayouts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import type { Clip, PayoutCycle } from "@/lib/types";

const MAX_CAMPAIGNS = 12;
const MAX_CLIPS = 5;

/** Reads the view history to price the balance, so it streams in after the page. */
async function Earnings({ requested }: { requested: number | null }) {
  const [owed, destination] = await Promise.all([getOwed(), getPayoutDestination()]);
  return <RequestPayoutCard available={owed?.total ?? null} requested={requested} destination={destination} />;
}

export default async function DashboardHome() {
  // Null in demo mode.
  const user = await getSessionUser();
  const userId = user?.id;
  // Admins land on the admin side (single authorized Google account).
  if (user && isAdminUser(user)) redirect("/admin");
  const { displayName, discord } = await getDashboardProfile(user);

  // The per-user reads don't depend on campaigns: start them now so they
  // run alongside the campaigns → funded-brands chain instead of after it.
  // Null means a read failed, which is shown as that and never as "none yet".
  const userDataPromise: Promise<[PayoutCycle[] | null, Clip[] | null]> = userId
    ? Promise.all([readUserPayouts(userId), readUserClips(userId)])
    : Promise.resolve([[], []]);
  // Don't leave a rejection unhandled if the campaigns chain throws first.
  userDataPromise.catch(() => {});

  const readable = await readCampaigns(userId);
  const campaigns = readable ?? [];
  const joinedActive = campaigns.filter((c) => c.isJoined && c.status === "active");
  const newCampaigns = campaigns.filter((c) => !c.isJoined && c.status === "active");
  const fundedBrands = await getFundedBrandIds(
    campaigns.map((c) => c.brandId).filter((b): b is string => Boolean(b))
  );
  const [payouts, clips] = await userDataPromise;

  const requested =
    payouts &&
    payouts.filter((p) => p.status === "awaiting_mark_paid").reduce((sum, p) => sum + p.estimatedAmount, 0);
  const flaggedClips = clips?.filter((c) => c.trackingStatus === "flagged").length ?? 0;
  const hasJoined = joinedActive.length > 0;
  const noClipsYet = clips?.length === 0;
  const isNew = noClipsYet && readable !== null && !hasJoined;
  const discordReady = discord.linked && discord.inGuild;
  const shownCampaigns = (hasJoined ? joinedActive : newCampaigns).slice(0, MAX_CAMPAIGNS);

  let campaignsTitle = hasJoined ? "Your active campaigns" : "Campaigns you can join";
  if (!readable) campaignsTitle = "Campaigns";
  let browseLabel = "See all campaigns";
  if (hasJoined) browseLabel = newCampaigns.length > 0 ? `Browse ${newCampaigns.length} more` : "Browse campaigns";

  let subtitle: ReactNode = today();
  if (!discordReady) subtitle = <DiscordNeeded linked={discord.linked} />;
  else if (isNew) subtitle = "Join a campaign to start earning";

  return (
    <>
      <Greeting
        name={displayName}
        isNew={isNew}
        subtitle={subtitle}
        action={
          <UploadClipsButton campaigns={joinedActive.map((c) => ({ slug: c.slug, name: c.name }))} primary={discordReady} />
        }
      />
      <div className="space-y-8 px-4 py-6 sm:px-8 sm:py-8">
        {flaggedClips > 0 && (
          <Link
            href="/dashboard/clips"
            prefetch={false}
            className="block rounded-card border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-ink transition-colors hover:bg-status-error/15"
          >
            {flaggedClips === 1 ? "1 clip is" : `${flaggedClips} clips are`} flagged and not counted for pay.{" "}
            <span className="font-semibold underline underline-offset-2">See why</span>
          </Link>
        )}

        <section aria-labelledby="payout-heading" data-tour="earnings">
          <SectionHead id="payout-heading" title="Earnings and payouts">
            <p className="hidden text-sm text-ink-faint sm:block">Views checked daily. Paid within 24 hours of a request.</p>
          </SectionHead>
          <Suspense
            fallback={
              <div
                aria-busy="true"
                aria-label="Working out your balance"
                className="h-[23.5rem] animate-pulse rounded-card bg-ink/5 motion-reduce:animate-none sm:h-[17rem] lg:h-[12.4rem]"
              />
            }
          >
            <Earnings requested={requested} />
          </Suspense>
        </section>

        <section aria-labelledby="campaigns-heading" data-tour="campaigns">
          <SectionHead id="campaigns-heading" title={campaignsTitle}>
            <HeadLink href="/dashboard/campaigns">{browseLabel}</HeadLink>
          </SectionHead>
          {!readable ? (
            <p className="text-sm text-ink-soft">We couldn&apos;t load the campaigns. Refresh the page to try again.</p>
          ) : shownCampaigns.length > 0 ? (
            <CampaignGrid
              campaigns={shownCampaigns}
              fundedBrandIds={[...fundedBrands]}
              compact
            />
          ) : (
            <EmptyState title="No open campaigns right now" body="New campaigns show up here as soon as a brand starts one." />
          )}
        </section>

        <section aria-labelledby="clips-heading" data-tour="clips">
          <SectionHead id="clips-heading" title="Recent clips">
            {!noClipsYet && <HeadLink href="/dashboard/clips">See all clips</HeadLink>}
          </SectionHead>
          {clips === null ? (
            <ClipsUnavailable />
          ) : noClipsYet ? (
            <div className="rounded-card border border-dashed border-line/25 p-6 sm:p-7">
              <p className="font-semibold text-ink">Your first clip will show here</p>
              <p className="mt-1 text-sm text-ink-soft">
                {hasJoined ? "Post a clip on your page" : "Join a campaign, post a clip on your page"}, then paste its link.
              </p>
            </div>
          ) : (
            <RecentClips
              clips={clips.slice(0, MAX_CLIPS)}
              campaignNames={new Map(campaigns.map((c) => [c.id, c.name]))}
            />
          )}
        </section>
      </div>
      {noClipsYet && readable && <DashboardTour viewerId={userId ?? "demo"} needsDiscord={!discordReady} />}
    </>
  );
}

function today(): string {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function DiscordNeeded({ linked }: { linked: boolean }) {
  return (
    <span>
      <span aria-hidden className="mr-2 inline-block h-2 w-2 rounded-full bg-status-warning" />
      {linked ? "Join our Discord server first." : "Link Discord first."} You need it to upload clips.
    </span>
  );
}

function SectionHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between gap-4">
      <h2 id={id} className="display text-xl">
        {title}
      </h2>
      {children}
    </div>
  );
}

function HeadLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="shrink-0 text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
    >
      {children}
    </Link>
  );
}
