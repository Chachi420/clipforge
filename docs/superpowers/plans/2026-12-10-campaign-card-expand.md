# Campaign card expand overlay — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Poster-style campaign cards that grow into an overlay with payout stats, requirements, top earners and one next-step button, plus a brand-set cover image.

**Architecture:** One additive column (`campaigns.cover_url`) flows through the existing `select("*")` reads and the three row mappers. Aggregates for the overlay come from one server action using the service client, fed through a pure, tested function. A shared client `CampaignGrid` owns open state, the `?campaign=` URL param and the View Transition, used by both the campaigns page and dashboard home.

**Tech Stack:** Next 14.2 App Router, TypeScript, Tailwind glass classes, lucide-react, Supabase JS, Node built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-10-campaign-card-expand-design.md`

## Global Constraints

- No new dependencies (no Framer Motion).
- Schema change additive only: `add column if not exists`. Run 025 on the live DB **before** deploy.
- `cover_url` is only put in insert/update objects when a value was given.
- Every rendered URL goes through `safeHref()`; input validated with `cleanOptionalUrl(…, "Cover image link")`.
- Top earners return `{ rank, views, amount }` only. No ids, names, emails.
- List pages do not call the overview action; only an open overlay does.
- Ended = `daysLeft <= 0` → status chip "Closed", rate/budget read "Closed", no join button.
- Demo mode (no Supabase env) keeps working.
- Verify with `npx tsc --noEmit` and `npm test`. Never `next build` while dev runs.
- Tap targets ≥ 44px; overlay is a full-screen sheet below `sm`.

## Review Focus

1. Brand creates a campaign while the live DB lacks `cover_url` and leaves cover empty → insert must succeed (key omitted). Covered in Task 1 by construction (conditional spread) + manual check.
2. `?campaign=<slug>` for a slug not in the list (pending/deleted/typo) → page renders, no overlay, no crash. Task 4.
3. Overview action fails or service client is null → overlay still shows everything except stats (shows "Stats unavailable"), button still works. Task 4.
4. Payout rows with `final_amount = null`, zero amounts, or one user across several cycles → summed per user, zero dropped. Task 2 tests.
5. Browser without `startViewTransition` or with reduced motion → overlay opens instantly. Task 4.

---

### Task 1: `cover_url` column, type, mappers, brand forms

**Files:**
- Create: `supabase/migrations/025_campaign_cover.sql`
- Modify: `lib/types.ts` (`Campaign`), `lib/db.ts` (`toCampaign`), `lib/brand-db.ts` (`toBrandCampaign`), `lib/admin-actions.ts` (`getAdminCampaignDetail`), `lib/mock.ts` (2 campaigns get covers), `lib/brand-actions.ts` (`CampaignBriefInput`, `createCampaignBrief`, `CampaignSettingsPatch`, `updateCampaignSettings`), `components/brand/CampaignBriefForm.tsx`, `app/brand/campaigns/[slug]/CampaignSettingsForm.tsx`

**Interfaces:**
- Produces: `Campaign.coverUrl?: string | null`; `CampaignBriefInput.coverUrl?: string | null`; `CampaignSettingsPatch.coverUrl?: string | null`.

- [ ] Migration: `alter table campaigns add column if not exists cover_url text;` with a header comment saying "run in SQL editor before deploying".
- [ ] Type + three mappers: `coverUrl: row.cover_url ?? null`.
- [ ] Create: `const coverUrl = cleanOptionalUrl(input.coverUrl, "Cover image link");` then `...(coverUrl ? { cover_url: coverUrl } : {})` in the insert.
- [ ] Edit: `if (patch.coverUrl !== undefined) update.cover_url = cleanOptionalUrl(patch.coverUrl, "Cover image link");`
- [ ] Forms: "Cover image link (optional)" input after the name field, `type="url"`, placeholder `https://…`, small 16:10 preview when `safeHref(value)` is truthy; pass `coverUrl: value.trim() || null`. Edit form: initial value `campaign.coverUrl ?? ""`, and only send it if changed (so a lagging DB can't break unrelated edits).
- [ ] `npx tsc --noEmit` → clean. Commit `feat: campaign cover image link`.

### Task 2: Overview aggregation (pure + server action)

**Files:**
- Create: `lib/campaign-overview-math.ts` (pure, no `@/` imports so node test can load it), `lib/campaign-overview.ts` (`"use server"`), `tests/campaign-overview.test.ts`

**Interfaces:**
- Produces:
  - `type PayoutRow = { user_id: string; status: string; estimated_amount: number | string | null; final_amount: number | string | null; total_views: number | string | null }`
  - `type TopEarner = { rank: number; views: number; amount: number }`
  - `type CampaignOverview = { clipCount: number; totalViews: number; paidOut: number; topEarners: TopEarner[] }`
  - `summarisePayouts(rows: PayoutRow[], top?: number): { paidOut: number; topEarners: TopEarner[] }` (top defaults 3)
  - `getCampaignOverview(slug: string): Promise<CampaignOverview | null>` (null = unavailable)

- [ ] **Tests first** (`tests/campaign-overview.test.ts`):
  - `sums one user across cycles and ranks by amount`: rows A 10+5, B 20, C 1 → topEarners amounts `[20, 15, 1]`, ranks `[1,2,3]`, views summed per user.
  - `uses final_amount when set, else estimated_amount`: `{final: 7, est: 9}` counts 7; `{final: null, est: 9}` counts 9.
  - `paidOut only counts status paid`: one paid 7 + one pending 9 → `paidOut === 7`.
  - `drops zero earners and caps at 3`: 5 users incl. one at 0 → length 3, no 0 amount.
  - `returns no identifiers`: `Object.keys(topEarners[0]).sort()` deep-equals `["amount","rank","views"]`.
  - String numerics (`"12.5"`) are handled.
- [ ] `npm test` → fails (module missing).
- [ ] Implement `summarisePayouts`. Money rounded to cents.
- [ ] `npm test` → passes.
- [ ] Server action: require `getSessionUser()` (null user → `null`); demo mode → clip count/views from `mock.clips` for the campaign, `paidOut: 0`, `topEarners: []`; live → `createServiceClient()` (null → `null`), look up campaign id by slug **excluding `status = 'pending'`**, `rpc("campaign_stats", { c_id })`, cycles by `campaign_id`, payouts `.in("cycle_id", ids)` selecting only the `PayoutRow` columns, then `summarisePayouts`. Errors → log server-side, return `null`.
- [ ] tsc clean. Commit `feat: campaign overview aggregates`.

### Task 3: New `CampaignCard` + `CampaignCover`

**Files:**
- Create: `components/CampaignCover.tsx`
- Modify: `components/CampaignCard.tsx` (rewrite)

**Interfaces:**
- Produces:
  - `CampaignCover({ campaign, className }: { campaign: Campaign; className?: string })` — cover image (safeHref) → known brand mark on tile → `iconUrl` centred on dark gradient → initial.
  - `isEnded(c: Campaign): boolean` (exported from `CampaignCard.tsx`) = `c.daysLeft <= 0`.
  - `CampaignCard({ campaign, funded?, onOpen, transitionName? }: { campaign: Campaign; funded?: boolean; onOpen: (c: Campaign) => void; transitionName?: string })`

- [ ] Card per spec sketch: 16:10 cover with chips (Private, status/Closed, Verified funds); name; platform chips; Reward rate / Total budget box ("Closed" both when ended; pot legacy shown as before); progress bar (100% + "Completed" when ended, hidden when no budget); "View campaign" button. Whole card is a `button`-role element (Enter/Space), ended cards `opacity-75`. `style={{ viewTransitionName: transitionName }}`.
- [ ] tsc clean (callers updated in Task 4 — commit both together).

### Task 4: `CampaignOverlay` + `CampaignGrid` (URL, transition, wiring)

**Files:**
- Create: `components/CampaignOverlay.tsx`, `components/CampaignGrid.tsx`
- Modify: `components/CampaignsExplorer.tsx`, `app/dashboard/page.tsx`, `app/globals.css` (view-transition + reduced-motion rules)

**Interfaces:**
- Consumes: Task 2 `getCampaignOverview`, `CampaignOverview`; Task 3 `CampaignCard`, `CampaignCover`, `isEnded`; `joinCampaign` from `lib/eligibility.ts`.
- Produces: `CampaignGrid({ campaigns, fundedBrandIds?, className? }: { campaigns: Campaign[]; fundedBrandIds?: string[]; className?: string })`

- [ ] `CampaignGrid`: open slug state. Open = `withTransition(() => { setOpen(slug); history.pushState(null, "", "?campaign=" + slug) })`; close = transition + `history.back()` if we pushed, else `replaceState` to strip the param. `popstate` → sync state from `location.search`. On mount, open if `?campaign=` matches a slug in `campaigns` (unknown slug: ignore). `withTransition` uses `document.startViewTransition` (with `flushSync`) only when present and `!matchMedia("(prefers-reduced-motion: reduce)").matches`. Only the opening card gets `transitionName = "campaign-card"`; overlay panel uses the same name.
- [ ] `CampaignOverlay({ campaign, funded, onClose })`: as spec sketch. Fetches `getCampaignOverview(slug)` on mount → skeleton → stats or "Stats unavailable". Requirements list from platforms, min views, duration, hashtags/tags, payout method, eligibility. Top earners hidden when empty; header "Final results" when ended else "So far". Button: ended → "Campaign ended" text; joined → Link "Open campaign"; private → "Apply for access" → invite-only text inline; else "Join campaign" → `joinCampaign(id)` → becomes "Open campaign", error shown inline (`role="alert"`). Esc/backdrop/× close; body scroll lock; focus close button on open, restore on close; `role="dialog" aria-modal aria-labelledby`. Phone: `inset-0` sheet, sticky bottom button with `pb-[max(1rem,env(safe-area-inset-bottom))]`.
- [ ] Wire: `CampaignsExplorer` renders `<CampaignGrid campaigns={initial} />`; dashboard home renders `<CampaignGrid campaigns={joinedActive.slice(0,3)} fundedBrandIds={[...fundedBrands]} className="md:grid-cols-2 xl:grid-cols-3" />`.
- [ ] `npx tsc --noEmit` + `npm test` clean. Manual (demo mode): 375px and desktop — open, close by ×/Esc/backdrop/back, deep link, unknown slug, private, paused, ended (set a mock `daysLeft: 0`).
- [ ] Commit `feat: campaign card expand overlay`.
