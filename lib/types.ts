// Domain types for Wondeed. Mirrors the Supabase schema 1:1.

export type Platform = "tiktok" | "instagram" | "youtube" | "x";
/** Platforms a clipper can connect and submit clips from. X tracking isn't live. */
export const CONNECTABLE_PLATFORMS: Platform[] = ["instagram", "youtube", "tiktok"];
/** Minimum gap between two automated bio checks of one account. The server
 *  enforces it (lib/actions.ts); the Verify button counts it down. */
export const BIO_CHECK_COOLDOWN_SECONDS = 45;
export type CampaignStatus = "active" | "paused" | "private" | "pending";
export type CampaignType = "per_view" | "bounty" | "pot";
export type PayoutMethod = "paypal" | "usdt_eth" | "usdc_eth" | "upi";
export type TrackingStatus = "tracking" | "not_tracking" | "flagged" | "pending_review";

export interface Campaign {
  id: string;
  slug: string;
  name: string;
  iconUrl: string;
  /** Brand-set cover image link (migration 025). Render via safeHref(). */
  coverUrl?: string | null;
  status: CampaignStatus;
  type: CampaignType;
  category: string;
  platforms: Platform[];
  /** methods the campaign pays clippers with (at least one) */
  payoutMethods: PayoutMethod[];
  /** rate per 100k views; per-platform overrides win over global */
  ratePer100k: number;
  platformRates?: Partial<Record<Platform, number>>;
  minViewsPerPost: number;
  minViewsTotal: number;
  /** Most views one post is paid for; null/undefined = no cap (migration 044). Shown to clippers only after they join. */
  maxPaidViewsPerClip?: number | null;
  daysLeft: number;
  startDate: string;
  budgetCap?: number;
  /** Brand's switch for the budget bar (migration 045). */
  showBudgetProgress?: boolean;
  /** Set only when the bar shows (lib/budget-progress.ts). `earned` is real USD, absent on public pages. */
  budgetProgress?: { earned?: number; pct: number };
  /** Stored admin-preview ratio (migration 046). Server only: lib/budget-display.ts drops it from every read. */
  budgetRatio?: number | null;
  /** Set only for admin viewers: budgetCap and budgetProgress.earned are already scaled by 1:ratio. */
  ratioPreview?: { ratio: number; realCap: number };
  durationMode: "deadline" | "budget";
  payoutMode: "payrate" | "pot";
  potValue?: number;
  bountyPot?: number;
  accountLimit?: number;
  rules: string;
  isJoined?: boolean;
  /** brand that owns the campaign — used for the "Verified funds" badge */
  brandId?: string;
  /** eligibility gating for joining the campaign */
  eligibilityType?: EligibilityType;
  minFollowers?: number | null;
  minAvgViews?: number | null;
  /** Dashboard visibility: only clippers with this many verified followers see it (null = everyone). */
  visibilityMinFollowers?: number | null;
  /** Randomiser campaign (050): clippers get one reel at a time and submit from it. */
  randomiserEnabled?: boolean;
  /** content requirements */
  promoFormats?: string[];
  aspectRatios?: string[];
  minDurationSec?: number | null;
  maxDurationSec?: number | null;
  requiredHashtags?: string[];
  requiredTags?: string[];
  sourceMaterialUrl?: string | null;
  /** Brand-provided links for clippers: Drive folder, brand kit, examples… */
  resourceLinks?: ResourceLink[];
  minClipsExpected?: number;
  requiresPreapproval?: boolean;
}

/** One labelled link a brand shares with the clippers on a campaign. */
export interface ResourceLink {
  label: string;
  url: string;
}

/** How a campaign gates who can join. */
export type EligibilityType = "open" | "followers" | "engagement" | "invite_only";

export const ELIGIBILITY_LABELS: Record<EligibilityType, string> = {
  open: "Open to all",
  followers: "Follower minimum",
  engagement: "Engagement minimum",
  invite_only: "Invite only",
};

export const ELIGIBILITY_DESCRIPTIONS: Record<EligibilityType, string> = {
  open: "Any clipper can join instantly.",
  followers: "Clippers need a verified account with at least X followers.",
  engagement: "Clippers need approved clips averaging at least X views.",
  invite_only: "Only clippers you invite can join.",
};

/** Rate multiplier tier: clippers with >= minFollowers earn rate * multiplier. */
export interface RateTier {
  id?: string;
  minFollowers: number;
  multiplier: number;
}

/** An invite to an invite-only campaign. */
export interface CampaignInvite {
  id: string;
  campaignId: string;
  clipperId: string | null;
  email: string | null;
  code: string;
  status: "pending" | "accepted" | "expired";
  createdAt: string;
}

export interface Bounty {
  id: string;
  campaignId: string;
  name: string;
  ratePer100k: number;
  requirements: string | null;
  isActive: boolean;
  clipCount: number;
  totalViews: number;
  budgetCap?: number;
  budgetUsedPct: number;
}

export interface Clip {
  id: string;
  campaignId: string;
  bountyId: string | null;
  platform: Platform;
  postUrl: string;
  accountHandle: string;
  streamerName: string;
  trackingStatus: TrackingStatus;
  views: number;
  likes: number;
  comments: number;
  engagementPct: number;
  /** Already requested or paid. 0 except for the clip's own clipper. */
  payout: number;
  /** Requested, paid and owed together (withEarned); null when it couldn't be worked out. */
  earned?: number | null;
  /** The max paid views per post this clip has reached; set by withEarned. Absent = not at its cap. */
  maxReached?: number | null;
  submittedAt: string;
  /** Why the clip was flagged or not approved, for its own clipper. */
  reviewNote?: string | null;
}

/** One campaign's part of a payout request. */
export interface Payout {
  id: string;
  campaignId: string;
  campaignName: string;
  status: "pending" | "paid";
  /** As the database wrote it; rows of one request share it exactly. */
  requestedAt: string;
  amount: number;
  views: number;
  clips: number;
  /** Where this request was sent; null on rows from before that was kept. */
  method: PayoutMethod | null;
  address: string | null;
}

/** Full address: for its owner only. Elsewhere show maskIdentifier(address). */
export interface SavedPayoutMethod {
  id: string;
  type: PayoutMethod;
  address: string;
}

export interface SocialAccount {
  id: string;
  platform: Platform;
  handle: string;
  /** Proven with the bio code (or by an admin): counts for follower rules. */
  verified: boolean;
  /** An admin approved a clip from this page (lib/approved-accounts.ts). */
  approved?: boolean;
  /** Empty for a page that was never connected, only approved from a clip. */
  verificationCode: string;
  followerCount: number;
  verifiedAt: string | null;
}

// "azure" (Microsoft) is no longer offered at sign-in; kept so existing
// accounts still show a label.
export type AuthProvider = "google" | "azure" | "discord";

export const AUTH_PROVIDER_LABELS: Record<AuthProvider, string> = {
  google: "Google",
  azure: "Microsoft",
  discord: "Discord",
};

export interface ClipperProfile {
  id: string;
  provider: AuthProvider;
  email: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string;
  status: "active" | "suspended";
  role: string;
  joinedAt: string;
  publicProfile: boolean;
  /** Discord link (set by Wondeed, see lib/discord/link.ts). */
  discordId?: string | null;
  discordUsername?: string | null;
  discordInGuild?: boolean;
  clipsApproved: number;
  avgClipsPerDay: number;
  activeDays: number;
}

export interface Team {
  id: string;
  name: string;
  referralCode: string;
  members: number;
  commissionEarned: number;
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  x: "X",
};

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  paypal: "PayPal",
  usdt_eth: "USDT (ETH)",
  usdc_eth: "USDC (ETH)",
  upi: "UPI",
};

// ---------- brand side ----------

export interface Brand {
  id: string;
  ownerId: string;
  name: string;
  logoUrl: string;
  contactEmail: string;
  createdAt: string;
  onboardingCompleted?: boolean;
}

export interface BrandTopup {
  id: string;
  brandId: string;
  amount: number;
  method: string | null;
  reference: string | null;
  recordedBy: string | null;
  createdAt: string;
}

/** Campaign row enriched for the brand dashboard (spend, views, clips). */
export interface BrandCampaign extends Campaign {
  spend: number;
  totalViews: number;
  clipCount: number;
  clipperCount: number;
}

export interface BrandKpis {
  activeCampaigns: number;
  spendMtd: number;
  viewsMtd: number;
  avgEcpm: number;
}

export interface CampaignClipperRow {
  userId: string;
  displayName: string;
  email: string;
  clips: number;
  views: number;
  earnings: number;
}

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  active: "Active",
  paused: "Paused",
  private: "Private",
  pending: "Pending approval",
};
