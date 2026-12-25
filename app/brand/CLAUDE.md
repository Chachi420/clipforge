# app/brand — brand app (campaign briefs, billing, per-campaign analytics)

## Access model: `requireBrand()` auto-provisions
- Every page (and every brand action) calls `requireBrand()` from `lib/brand-actions.ts`. It is a React `cache()`d `brandContext()`: layout and page share one call per render; server actions run outside a render and always check afresh.
- It **turns the caller into a brand**: if `profiles.role !== "brand"` (and the user isn't an admin) it updates the role to `brand`, then upserts a `brands` row (`onConflict: "owner_id"`, because layout and page can race). The DB allows this self-promotion (migration 017 relaxed 013's trigger: only `admin` and `status` changes are blocked).
- Consequence: never render a `/brand` link a clipper can trigger by prefetch. `components/WarmLink.tsx` says so explicitly. Discord brand tools use `requireExistingBrand` in `lib/discord/interactions.ts` instead, which refuses non-brands.
- `requireBrand` redirects to `/brand/login` when signed out and throws `"Demo mode…"` without Supabase env.
- The brand-access request flow (`/brand/request`, `brand_requests`, admin `/admin/requests`) still exists alongside auto-provision.

## `layout.tsx`
- `force-dynamic`. Reads `x-pathname` (set by middleware); `/brand/login` and `/brand/request` render bare (no sidebar, no guard).
- Races `requireBrand()` against an 8 s timeout: `NEXT_REDIRECT` errors are re-thrown, a timeout → `/brand/login?next=/brand/request`, anything else → `/dashboard`.
- Demo mode renders the shell with a placeholder brand.
- `loading.tsx` is inside this segment for the same #46 reason as admin.

## Pages
| Route | Data | Writes |
|---|---|---|
| `/brand` | `getBrandKpis`, `getBrandCampaigns` (`lib/brand-db.ts`) | `BrandOnboardingModal` (`completeBrandOnboarding`) when `brand.onboardingCompleted` is false |
| `/brand/campaigns` | `getBrandCampaigns(brandId)` | — |
| `/brand/campaigns/new` | — | `components/brand/CampaignBriefForm.tsx` → `createCampaignBrief` |
| `/brand/campaigns/[slug]` | `getBrandCampaign(brand.id, slug)` then `getViewsTimeseries(…, 30)`, `getCampaignClips(…, 50)`, `getCampaignClippers`, `getBounties` | `CampaignSettingsForm` (`updateCampaignSettings`, reads `getCampaignRateTiers`), `PauseResumeButton` (`pauseCampaign`/`resumeCampaign`), `BountyManager` (`createBounty`/`toggleBounty`/`deleteBounty`), `InviteManager` (`inviteClipper`/`revokeInvite`/`getCampaignInvites` from `lib/eligibility.ts`), `RandomiserPanel` (`getReelCounts`/`setRandomiser`/`uploadReels` from `lib/reel-actions.ts`) |
| `/brand/billing` | `getBrandBalance`, `getBrandTopups` | `TopupRequestForm` → `requestTopup` (emails the admin; fails loudly if the email can't send) |
| `/brand/settings` | brand from `requireBrand()` | `BrandSettingsForm` → `updateBrandProfile`, `deleteAccountAction` |
| `/brand/support` | `getMyFeedback()` | `FeedbackPanel` |
| `/brand/agents` | `listApiKeys("brand")` | MCP brand keys |
| `/brand/request` | own `createClient()` auth read + `getUserRole`, each raced with a timeout | `RequestForm` → `requestBrandAccess` |
| `/brand/login` | client page, `signInWithOAuth` via `lib/supabase/client.ts` | — |

## Campaign creation flow (end to end)
1. `createCampaignBrief` (`lib/brand-actions.ts`): validates name/rate, `slugify()` + numeric suffix until free, inserts `status: "pending"` with `max_paid_views_per_clip = cleanViewCap(...)` (`lib/view-cap.ts`), inserts `campaign_rate_tiers`, emails the admin (`notifyCampaignSubmitted`, `lib/admin-email.ts`), returns `{ slug }`.
2. Pending campaigns are invisible to clippers (RLS + `.neq("status","pending")` in `lib/db.ts`).
3. Admin approves in `/admin/campaigns` (or the email link / Discord button). `approveCampaign` checks the brand balance; `components/admin/TopupDialog.tsx` records a top-up and approves in one go.
4. Live: `pauseCampaign` only flips `active → paused`; `resumeCampaign` refuses when days ran out, the budget cap is reached, or brand funds are used up (`outOfFunds`).
5. Ending: daily cron `enforce-limits` and admin "Refresh views now" call `endCampaign` (`lib/campaign-limits.ts`) at the budget cap; migration 032 stamps `ended_at`.

## Data access
- `lib/brand-db.ts` uses the **cookie client** (`createClient()`), so RLS scopes rows. Callers still pass the verified `brandId` from `requireBrand()`; never take a brand id from the client.
- Writes check ownership with `ownCampaign(supabase, brandId, campaignId)` / `ownBounty(...)` inside `lib/brand-actions.ts` before updating.
- Locked columns: migration 021 (fees, review fields, bounty rates on live campaigns), 041 (slug), 046 (`budget_display_ratio`). A brand-side update that touches one fails with a trigger error; `updateCampaignSettings` only sends the fields the form changed.
- `updateCampaignSettings` retries without `resource_links` when the DB predates 026 and the list is empty. Pattern for optional columns: drop the field only when it carries nothing.
- After a change to `max_paid_views_per_clip` (the per-post view cap), `updateCampaignSettings` runs `enforceLimits(adminDb(), [id])` (service role) so the owed total refreshes and an over-budget campaign ends right away instead of at the next cron. Failures there are logged, not thrown.

## Randomiser tab (#175, #178)
- `RandomiserPanel.tsx` is its own tab, not part of `CampaignSettingsForm`: the switch and the upload act at once, no Save button.
- Switch: disabled until `getReelCounts` reports at least one reel (turning off is always allowed). Turning off asks `window.confirm` first because `setRandomiser(id, false)` releases every held reel.
- CSV upload: read in the browser with `file.text()` (1 MB client limit), previewed with a quote-aware splitter that is display-only; the server (`uploadReels`) parses for real and returns `{ added, skipped, errors }`. Add-only, duplicates skipped, nothing deleted. Example CSV is a `data:` URL.
- Shows reel total and held count only. Reel rankings are admin-only: never render them here.

## Revalidation
Most brand writes call `revalidatePath("/brand", "layout")`; admin writes that affect brands do the same. New brand writes should follow that unless they only touch one page.
