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
  `app/brand/campaigns/[slug]/CampaignSettingsForm.tsx` (edit); validated
  with the existing `cleanOptionalUrl` helper (http/https only). There is no
  admin campaign editor (admin can only change rate and take rate), so the
  admin side only reads the field.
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
  4. Otherwise → "Join campaign" → `joinCampaign()` from `lib/eligibility.ts`;
     on success the button becomes "Open campaign". Eligibility errors shown
     inline (reuse `missingMessage` logic from `CampaignDetail`).
  - Discord (decided 2026-12-10: join first). Joining never waits on
    Discord, matching the server. If a joined clipper has no Discord link or
    isn't in the server, show a small note under the button with
    `DiscordConnectCard` ("Link Discord to post clips").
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

## Verified bindings (checked 2026-12-10)

Every place `cover_url` must be wired, so brand creation, brand editing and
the clipper card stay in sync:

| Layer | File | Change |
|---|---|---|
| DB | `supabase/migrations/025_campaign_cover.sql` | `add column if not exists cover_url text`. 025 is free on all branches. |
| Type | `lib/types.ts` `Campaign` | `coverUrl?: string \| null` (`BrandCampaign` extends it) |
| Clipper read | `lib/db.ts` `toCampaign` | `coverUrl: row.cover_url ?? null` |
| Brand read | `lib/brand-db.ts` `toBrandCampaign` | same |
| Admin read | `lib/admin-actions.ts` `getAdminCampaignDetail` | same (inline copy of `toCampaign`) |
| Brand create | `lib/brand-actions.ts` `CampaignBriefInput` + `createCampaignBrief` insert | `coverUrl?: string \| null` → `cleanOptionalUrl(..., "Cover image link")` |
| Brand edit | `lib/brand-actions.ts` `CampaignSettingsPatch` + `updateCampaignSettings` | same, only when `patch.coverUrl !== undefined` |
| Forms | `CampaignBriefForm.tsx`, `CampaignSettingsForm.tsx` | input next to the name; pass through like `sourceMaterialUrl` |
| Demo | `lib/mock.ts` | covers on a couple of campaigns |
| Render | card/overlay `<img src>` | through `safeHref()` (`lib/safe-url.ts`) |

Already safe, no change: all campaign reads use `select("*")`
(`lib/db.ts:110,124`, `lib/brand-db.ts:165,184`, admin detail), so the
column arrives as soon as it exists.

**Deploy order (important).** The live DB is behind its migrations. If
`createCampaignBrief` sends `cover_url` before 025 is run, Postgres rejects
the insert and **no brand can create a campaign**. Either run 025 in the SQL
editor before the deploy goes live, or only put `cover_url` into the
insert/update object when a value was given (do both).

Other facts checked:

- Paid out = `payouts.status = 'paid'`, amount `coalesce(final_amount,
  estimated_amount)`: same rule as `lib/admin-export.ts:119`; both mark-paid
  paths (`lib/admin-actions.ts:177`, `app/api/admin/action/route.ts:445`) set
  `final_amount`.
- `payouts` has no `campaign_id`; go through `payout_cycles.campaign_id`
  (RLS limits cycles to participants, so use the service client).
- Service client: `createServiceClient()` returns `null` without env; treat
  null as demo mode / "stats unavailable", never throw in the overlay.
- Join: the UI uses `joinCampaign` from `lib/eligibility.ts` (the one in
  `lib/actions.ts` just forwards to it). Joining does **not** require Discord;
  Discord is checked when posting clips (`lib/actions.ts:86`,
  `ensureCanPost`). Button step 4 is therefore a UI nudge, not a server rule.
- Ended: the cron sets `days_left = 0` and pauses. A brand can still
  `resumeCampaign` with `days_left = 0` (status active, 0 days); with
  "ended = daysLeft <= 0" that card shows Closed, which is the wanted result.
  Raising days in settings (min 1) reopens it.
- Not in scope but read `icon_url` and could use the cover later: the public
  showcase (`lib/showcase.ts`) and the Discord announce embed
  (`lib/discord/notify.ts`).

## Left to the builder

- Exact file split (overlay sub-components), skeleton look, chip icon set.
- Where in those forms the cover link field sits (my call: near the top,
  after the campaign name, with a small preview).

## Checks

- Unit test for the top-earners aggregation (pure function over payout rows):
  sums per user, ranks by amount, drops zero, returns no identifiers.
- `npx tsc --noEmit`, `npm test`, manual check on local dev (demo mode) at
  phone (375px) and desktop widths; Vercel preview for the real build.
