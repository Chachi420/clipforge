# components — shared UI (root), admin tables (`admin/`), brand forms (`brand/`), Liquid Glass effects (`glass/`)

## Client/server split
- Most root components are client components (`"use client"` on line 1). The server ones (no directive) are presentational and safe to render from RSC without shipping JS: `showcase.tsx`, `CampaignBriefDisplay.tsx`, `CampaignBrief.tsx` (`CampaignBrief`, `CampaignFacts`, `CampaignFiles`, `LockedBrief`), `CampaignMoney.tsx`, `campaign-meta.tsx`, `MarketingFooter.tsx`, `JsonLd.tsx`, `RecentClips.tsx`, `CampaignResources.tsx`, `CampaignCover.tsx`, `EarnedClipTable.tsx`, `ClipAccounts.tsx`, `BrandMark.tsx`, `GuideLinks.tsx`, `BudgetProgress.tsx`, `BookCallCta.tsx`, `DiscordCta.tsx`, `DiscordLogo.tsx`, `glass/Ambient.tsx`, `glass/filters.tsx`, `admin/CampaignStatsCard.tsx`, `brand/BudgetProgressField.tsx`.
- **`ui.tsx` is `"use client"`** (its `Dialog` uses `useEffect`, and `HeadLink` uses `WarmLink`), so `Card`, `Badge`, `Stat`, etc. are client-boundary components even inside server pages. Props passed to them must be serializable; don't pass functions from a server page.
- A client component may import server actions from `"use server"` files (that is how every form here works) but must never import `lib/db.ts`, `lib/admin-db.ts`, `lib/supabase/service.ts` or anything else that reads secrets.
- Constants a server component maps over at module scope must not come from a client module (RSC boundary breaks the production build); that is why `lib/content-options.ts` exists separately from `brand/ContentRequirementsSection.tsx`.

## Calling actions from components
- Always `await call(action(...))` inside try/catch and show `e.message` (`lib/action-result.ts`). `tests/action-result.test.ts` fails the build if a wrapped action is called without `call(`.
- After a successful mutation that the server didn't revalidate, call `router.refresh()` (e.g. `admin/RefreshViewsButton.tsx`, `CampaignGrid.tsx`). Remember the 60 s client router cache (`staleTimes` in `next.config.js`).
- Read-style server actions used from the client: `admin/TopupRecorder.tsx` (`getAllBrands`, `getRecentTopups`), `CampaignOverlay.tsx` (`getCampaignOverview`, only when an overlay opens), `brand/…/InviteManager.tsx` (`getCampaignInvites`).

## Design primitives
- `ui.tsx`: `Card`, `NightCard`, `Badge`, `Button`, `Stat`, `ProgressBar`, `EmptyState`, `SectionHead`, `HeadLink`, `Skeleton`, `Dialog` (Escape closes), `Field`, `FieldGroup`, `inputCls`, `chipStateCls`, `PlatformDot`. Monochrome, borders not shadows (comment at the top of the file); reuse these before adding new primitives.
- `motion.tsx`: `usePrefersReducedMotion`, `useInView`, `Reveal`, `CountUp`. Used by marketing pages (`app/clip/*`, `app/brands`, `app/campaigns`, `app/faq`, `app/pricing`, `app/trust`, `app/onboard`), not by the app surfaces.
- `glass/`: `Ambient` (background), `LiquidGlassFilters` + `refractInit` (inline SVG filters and a `<script dangerouslySetInnerHTML>` that adds `lg-refract` on Chromium), mounted once in `app/layout.tsx` with `GlassPointer` (one delegated `pointermove` listener; off for reduced motion / no hover). `GlassSegmented`, `GlassSlider` (`GlassRange`), `LiquidLens` (`useLiquidLens`) are used by `EarningsCalculator.tsx`.
- `.admin-shell` (in `app/globals.css`) disables ambient animation and glass blur under `/admin`; admin components should stay plain.
- `WarmLink.tsx`: prefetches on pointer intent (50 ms) and loads `MOST_USED` routes when phone menus open. **Never use it for a `/brand` link a clipper can see**: rendering any `/brand` page runs `requireBrand()`, which converts the account to a brand. Does nothing in `next dev`.

## admin/
All client components, each backing one admin page (see `app/admin/CLAUDE.md`): `ClipReviewQueue` (; single + bulk review, handle fill), `CampaignAdminTable`, `TopupRecorder`, `BrandTable`, `ClipperTable`, `UserTable`, `BrandRequestQueue`, `FeedbackTriage`, `CampaignDetailActions`, `BudgetRatioCard`, `TopupDialog` (record top-up then approve), `RefreshViewsButton`, `AdminNav`, `ReelRankingCard` (randomiser switch + reel/clip ranking; builds its CSVs in the browser with a formula-safe `cell()`, a copy of the private one in `lib/payout-history.ts`).
- `SortableTable.tsx`: `useSort(rows, columns)` + `SortTh`. Define `columns` at module scope (it's a `useMemo` dependency); the pure sort is `lib/table-sort.ts` (tested). Call `useSort` above any early return.

## brand/
Client forms for the brand app: `CampaignBriefForm` (create brief → `createCampaignBrief`), `ContentRequirementsSection`, `EligibilitySection`, `PayoutMethodsField`, `ResourceLinksEditor` (`lib/resource-links.ts`, `safeHref`), `CoverUrlField` (uploads to Supabase Storage via `lib/supabase/client.ts`, bucket policy in migration 028), `BrandSettingsForm`, `BrandOnboardingModal`, `BudgetProgressField`. The per-campaign edit forms live next to their page in `app/brand/campaigns/[slug]/`.

## Randomiser reels (#175)
- `ReelPanel.tsx`: the clipper's one held reel on a randomiser campaign page. Loads with `getMyReel`, claims with `getReel` (returns `ReelClaim`: a reel, or `why` = `posted_all` / `all_taken`, each with its own message), submits 1-2 links (Instagram box, YouTube box, checked with `detectPlatform`) through the normal `uploadClips`, which ties them to the held reel server-side. Drive link goes through `safeHref`. `CampaignDetail` hides Upload clips when its `randomiser` prop is set for a joined clipper.

## Heavier client components
`ClipTable.tsx` (used via `EarnedClipTable` on dashboard home, clips and campaign pages), `AccountsView.tsx`, `RequestPayoutCard.tsx`, `SettingsView.tsx`, `campaign-overlay-sections.tsx`, `PayoutMethods.tsx`, `glass/LiquidLens.tsx`, `Sidebar.tsx`. Nothing in the repo uses `next/dynamic`.

## Gotchas
- Public copy in every root `components/*.tsx` file is scanned by `tests/site-facts.test.ts` (rates private, no platform fee, payout methods, X not live, budget shown as percent only). Run `npm test` after copy edits here.
- User-supplied URLs (clip links, brand sites, cover/logo URLs) go through `safeHref` from `lib/safe-url.ts` before reaching `href`/`src`.
- Hooks `useDiscordLink.ts` and `useUnread.ts` live here, not in a `hooks/` folder.
