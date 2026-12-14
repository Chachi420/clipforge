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
import { getCampaigns, getFundedBrandIds, getProfile, isLive, readUserClips, readUserPayouts } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { profile as mockProfile } from "@/lib/mock";
import type { Clip, PayoutCycle } from "@/lib/types";

const MAX_CAMPAIGNS = 4;
const MAX_CLIPS = 5;

/** Reads the view history to price the balance, so it streams in after the page. */
async function Earnings({ requested }: { requested: number | null }) {
  const [owed, destination] = await Promise.all([getOwed(), getPayoutDestination()]);
  return <RequestPayoutCard available={owed?.total ?? null} requested={requested} destination={destination} />;
}

export default async function DashboardHome() {
  let userId: string | undefined;
  let profile = mockProfile;
  if (isLive()) {
    const user = await getSessionUser();
    userId = user?.id;
    if (userId) {
      const p = await getProfile(userId);
      // Admins land on the admin side (single authorized Google account).
      if (isAdminUser(user)) redirect("/admin");
      if (p) profile = p;
    }
  }

  // The per-user reads don't depend on campaigns: start them now so they
  // run alongside the campaigns → funded-brands chain instead of after it.
  // Null means a read failed, which is shown as that and never as "none yet".
  const userDataPromise: Promise<[PayoutCycle[] | null, Clip[] | null]> = userId
    ? Promise.all([readUserPayouts(userId), readUserClips(userId)])
    : Promise.resolve([[], []]);
  // Don't leave a rejection unhandled if the campaigns chain throws first.
  userDataPromise.catch(() => {});

  const campaigns = await getCampaigns(userId);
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
  const isNew = noClipsYet && !hasJoined;
  const discordReady = Boolean(profile.discordId && profile.discordInGuild);
  const shownCampaigns = (hasJoined ? joinedActive : newCampaigns).slice(0, MAX_CAMPAIGNS);

  let browseLabel = "See all campaigns";
  if (hasJoined) browseLabel = newCampaigns.length > 0 ? `Browse ${newCampaigns.length} more` : "Browse campaigns";

  let subtitle: ReactNode = today();
  if (isNew) subtitle = "Join a campaign to start earning";
  else if (!discordReady) subtitle = <DiscordNeeded linked={Boolean(profile.discordId)} />;

  return (
    <>
      <Greeting
        name={profile.displayName}
        isNew={isNew}
        subtitle={subtitle}
        action={
          <UploadClipsButton campaigns={joinedActive.map((c) => ({ slug: c.slug, name: c.name }))} primary={discordReady} />
        }
      />
      <div className="space-y-9 px-4 py-6 sm:px-8 sm:py-8">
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
                className="h-[22rem] animate-pulse rounded-card bg-ink/5 motion-reduce:animate-none lg:h-[13.5rem]"
              />
            }
          >
            <Earnings requested={requested} />
          </Suspense>
        </section>

        <section aria-labelledby="campaigns-heading" data-tour="campaigns">
          <SectionHead id="campaigns-heading" title={hasJoined ? "Your active campaigns" : "Campaigns you can join"}>
            <HeadLink href="/dashboard/campaigns">{browseLabel}</HeadLink>
          </SectionHead>
          {shownCampaigns.length > 0 ? (
            <CampaignGrid
              campaigns={shownCampaigns}
              fundedBrandIds={[...fundedBrands]}
              columns="md:grid-cols-2"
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
      {noClipsYet && <DashboardTour viewerId={userId ?? "demo"} needsDiscord={!discordReady} />}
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
