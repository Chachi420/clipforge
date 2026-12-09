# Campaign card + expand-in-place overlay — design

Date: 2026-12-10 · Branch: `campaign-card-expand` (from `remove-microsoft-login`, which already removed the filter panel)

## Intent

Clippers browsing campaigns in the signed-in dashboard should see visual,
poster-like cards. Tapping a card grows it into a large overlay (Netflix
style) that answers "is this worth my time?" — what it pays, how much has
been paid out, how busy it is, what's required, what top clippers earned —
and ends with the one next step for that clipper. Works well on phones,
where most clippers are.

## Goals

- New `CampaignCard`: cover image, status chips over it, name, platform chips,
  Reward rate / Total budget box, campaign progress bar, "View campaign".
- Click/tap grows the card into an overlay (browser View Transitions API).
- Overlay: cover, status line, name, paid-out progress, stats chips (clips
  posted, views, platforms), brief/description, requirements checklist,
  top earners (top 3, anonymous), and a context-aware bottom button.
- Shareable/back-button friendly: open state lives in `?campaign=<slug>`.
- Mobile-first layout for both card and overlay.

## Non-goals

- No public / logged-out "Past campaigns" page (user: not for now).
- No new "apply for access" backend. Private campaigns keep today's behaviour
  (invite-only explanation).
- No new animation dependency (no Framer Motion).
- No filters/sorting (removed in commit f2f2199).
- The full page `/dashboard/campaigns/[slug]` stays as-is (uploads, clip
  table, payout cycles live there).

## Anti-goals (failure even if it "works")

- Dashboard gets slower: the list must not fetch per-card stats; overlay data
  loads only on open.
- Leaking other clippers' identities or emails in top earners.
- Overlay unusable on a phone (unreachable button, can't close, page behind
  scrolls).
- Rate/budget numbers shown for ended campaigns (show "Closed" instead).

## Constraints (from the codebase)

- Next 14.2 App Router, Tailwind, glass design system (`glass-btn`,
  `glass-btn-primary`, `glass-chip`, `rounded-card`, `bg-surface`), lucide icons.
- Cards render in `components/CampaignsExplorer.tsx` (`/dashboard/campaigns`)
  and `app/dashboard/page.tsx` (dashboard home, passes `funded`).
- `Campaign` (lib/types.ts) has `iconUrl` but no cover. Brand logos are URL
  text fields (`logo_url`); `lib/brand-logos.ts` has bundled marks + tile
  colours for known brands.
- RLS: clippers can only read their own `clips` and `payouts`. Aggregates
  (clips posted, views, paid out, top earners) must be computed server-side
  with the service client (`lib/supabase/service.ts`), returning only
  aggregate numbers.
- `campaign_stats(c_id)` SQL function exists (clip_count, total_views) but is
  not security definer — call it via the service client.
- Live DB is behind its migrations; schema changes must be additive and
  safe to paste into the SQL editor (`add column if not exists`).
- Demo mode (no Supabase env) must keep working: mock data needs the new
  fields.
- Discord linking UI exists: `DiscordConnectCard` (props `inGuild`,
  `username`); profile has `discordInGuild`, `discordUsername`.
- Verify with `npx tsc --noEmit` + `npm test`; never `next build` while dev runs.

## Approaches considered

1. **View Transitions API (picked).** `document.startViewTransition` with a
   shared `view-transition-name` on the card and the overlay panel; browser
   morphs one into the other. Chrome/Edge/Safari 18+ get the grow; others get
   an instant/fade open. No dependency.
2. Framer Motion `layoutId`. Works everywhere, finer springs, but ~40 KB on
   every dashboard page right after the speed work. Rejected.
3. Plain fade/scale modal. Simplest, but loses the "card grows" feel the
   user asked for. Rejected.

User picked 1, plus "optimise for mobile".

## Design

### Data

- Migration `025_campaign_cover.sql`: `alter table campaigns add column if
  not exists cover_url text;` (additive only).
- `Campaign.coverUrl?: string` mapped in `lib/db.ts` (and brand/admin mappers
  that build `Campaign`), mock data gets a couple of covers.
- Cover is set as a link (same pattern as `logo_url`) in the brand forms
  `components/brand/CampaignBriefForm.tsx` (create) and
  `app/brand/campaigns/[slug]/CampaignSettingsForm.tsx` (edit), and in the
  admin campaign editor; validated with the existing
  `cleanOptionalUrl` helper (https only).
- Fallback when no cover: known brand mark on its tile colour
  (`lib/brand-logos.ts`), else `iconUrl` centred on a dark gradient, else the
  brand initial (like `BrandMark`).
- New server action `getCampaignOverview(slug)` (in `lib/actions.ts` or a new
  `lib/campaign-overview.ts`): requires a signed-in user, then with the
  service client returns
  `{ clipCount, totalViews, paidOut, budgetCap, topEarners: {rank, views, amount}[] }`.
  - `paidOut` = sum of `coalesce(final_amount, estimated_amount)` for payouts
    with `status = 'paid'` on the campaign's cycles.
  - Top earners = per user, sum of `coalesce(final_amount, estimated_amount)`
    and `total_views` across the campaign's cycles, top 3 by amount, amount
    > 0. Return rank/views/amount only — never user ids, names or emails.
  - Demo mode: derive from mock data.
- The list page does not call this; the overlay calls it when it opens and
  shows skeletons until it returns.

### Card (`components/CampaignCard.tsx`, rewritten)

```
┌────────────────────────────┐
│ [🔒 Private] [Closed]      │  cover 16:10, object-cover,
│        cover / mark        │  bottom fade into card
├────────────────────────────┤
│ Campaign name              │
│ (YouTube)(Instagram)(TikTok)(X)   platform chips with icons
│ ┌ Reward rate │ Total budget┐
│ │ $300/100K   │ $5,000      │  ended: "Closed" / "Closed"
│ └─────────────┴─────────────┘
│ Campaign progress   42% / Completed
│ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬               budget used if known, full when ended
│ [      View campaign ↗     ] │
└────────────────────────────┘
```

- Chips on cover: Private (lock), status (Active / Paused / Closed). Keep
  "Verified funds" (dashboard home `funded`) as a chip on the cover.
- Ended = `daysLeft <= 0` (my call: `CampaignStatus` is only
  active | paused | private | pending, and the scan-clips cron pauses a
  campaign when its days run out). Status chip then reads "Closed".
  Ended cards render slightly dimmed.
- Whole card is the tap target (button), plus the visible "View campaign"
  button; both open the overlay. Keyboard: Enter/Space.
- Grid: 1 column on phones, 2 on `sm`, 3 on `xl` (as today).

### Overlay (`components/CampaignOverlay.tsx`, new)

```
┌──────────────────────────────────┐
│ cover (full width, 16:9)     [×] │
│ ● Ended · 🔒 Private             │
│ Campaign name                    │
│ one-line summary (ended: "This campaign has ended…")
│ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬           │
│ $X of $Y paid to clippers   Fully paid out
│ (👥 8.7K clips) (👁 11.3M views) (▶ ◎ ♪ 𝕏)
│ brief / description              │
│ Requirements                     │
│  ✓ Post on …                     │
│  ✓ Min N views to qualify / no minimum
│  ✓ Clip length, hashtags (if set)│
│  ✓ Paid by <payout method>       │
│ Top earners            FINAL / SO FAR
│  1  Top earner    391,778 views  $559.42
│ [        primary action        ] │
└──────────────────────────────────┘
```

- Desktop: centred panel, `max-w-3xl`, `max-h-[90dvh]`, scrolls inside,
  backdrop blur/dim, page scroll locked.
- Phone (< sm): full-screen sheet (`inset-0`, rounded top only), cover at
  top, close button top-right inside the safe area
  (`env(safe-area-inset-top)`), content scrolls, **primary button sticky at
  the bottom** with safe-area padding, all targets ≥ 44px.
- Requirements built from existing fields: platforms, `minViewsTotal` /
  `minViewsPerPost`, duration, hashtags/tags, payout method, eligibility.
  The full brief stays gated as today ("full rules after you join").
- Top earners hidden when there are none; header label "Final results"
  when ended, "So far" otherwise.
- Primary button, in order:
  1. Ended → none (or quiet "Campaign ended").
  2. Joined → "Open campaign" → `/dashboard/campaigns/[slug]`.
  3. Private → "Apply for access" → today's invite-only explanation.
  4. Discord not linked / not in server → "Connect Discord" → small dialog
     with `DiscordConnectCard`.
  5. Otherwise → "Join campaign" → existing `joinCampaign()`; on success the
     button becomes "Open campaign". Eligibility errors shown inline (reuse
     `missingMessage` logic from `CampaignDetail`).
- Close: × button, backdrop click, Escape, browser back. Focus moves into
  the overlay on open (close button) and returns to the card on close.
  `role="dialog"`, `aria-modal`, labelled by the campaign name.

### Expand animation + URL

- Open: `startViewTransition(() => { set state; push ?campaign=slug })`.
  The card's root has `view-transition-name: campaign-<id>` only while it is
  the one opening/closing; the overlay panel takes the same name while open.
- Close reverses it. Back button: listen to `popstate`, close with the same
  transition.
- Unsupported browser or `prefers-reduced-motion`: open/close without the
  morph (plain fade via CSS).
- Deep link: `/dashboard/campaigns?campaign=<slug>` opens the overlay on
  load if the slug is in the list.
- The profile's Discord state is needed for the button: pass
  `discordLinked`/`inGuild` from the page (server) into `CampaignsExplorer`
  and the dashboard home grid.

## Left to the builder

- Exact file split (overlay sub-components), skeleton look, chip icon set.
- Where in those forms the cover link field sits (my call: near the top,
  after the campaign name, with a small preview).

## Checks

- Unit test for the top-earners aggregation (pure function over payout rows):
  sums per user, ranks by amount, drops zero, returns no identifiers.
- `npx tsc --noEmit`, `npm test`, manual check on local dev (demo mode) at
  phone (375px) and desktop widths; Vercel preview for the real build.
