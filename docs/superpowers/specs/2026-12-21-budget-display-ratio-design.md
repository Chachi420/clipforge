# Admin-only budget ratio preview (1:N)

Status: BUILT 21 Dec 2026 on `feat/budget-ratio-admin-preview`. Migration 046 must be run before deploy.
Builds on the live budget bar (PR #135, migration 045): `docs/superpowers/specs/2026-12-21-budget-progress-bar-design.md`.

## What was asked for
A per-campaign checkbox and a ratio input. When on, the budget a campaign shows is multiplied by N, and so is the amount paid to clippers: a $100 budget at 1:20 shows as $2,000 and $70 paid shows as $1,400. The percent and the bar fill do not change. The owner first wanted this shown to all clippers, and then asked for it to be built "visible to all, with one condition in one place that restricts it to admin only".

## What was built, and what was not
- **Built:** an **admin-only preview**. The ratio is applied only when the viewer is an admin. Admins see the multiplied numbers with a visible tag (`1:20 preview`, `Admin preview 1:20. Real budget $100.`), so a preview is never mistaken for real money.
- **Not built, on purpose:** a mode where clippers see multiplied dollars. A clipper decides where to spend hours from the budget and earnings shown. A figure 20 times the real one is a false statement about money made by the platform, and it contradicts the clipper's own payout card (which shows the real amount). There is no "everybody" mode and no switch for one. Turning it on for clippers would be a new decision made in its own change, not a one-word edit here.
- Honest alternatives if the goal is "show clippers we pay out": a platform-wide real "paid out so far" counter, "N clippers paid this week", a recent anonymous payouts strip.

## The one gate
`lib/budget-display.ts`:

```ts
export const canSeeBudgetRatio = (viewerIsAdmin: boolean): boolean => viewerIsAdmin === true;
```

Every other function asks this one. `forViewer(campaign, viewerIsAdmin)` is the last step of every campaign read.

```text
loadCampaigns / getCampaign
  addBudgetProgress          (real numbers, as before)
  forViewer(campaign, isAdmin)
    drop stored budgetRatio always
    if !canSeeBudgetRatio or no cap or ratio < 2 -> return real numbers
    else scale budgetCap and budgetProgress.earned, keep pct, add ratioPreview {ratio, realCap}
getPublicCampaigns           (no cookies) -> forViewer(..., false), and withoutMoney clears ratio fields
```

`isAdmin` comes from `viewerIsAdmin()` = `isAdminUser(await getSessionUser())` (email in `ADMIN_EMAILS`, confirmed, Google provider), computed once per request in `loadCampaigns`.

## Data and who can set it
- `campaigns.budget_display_ratio numeric`, null = off. Check: whole number from 2 to 1000.
- Trigger `campaigns_lock_budget_ratio`: a signed-in non-service session cannot change the value (raises `budget_display_ratio is set by admins only`). So a brand cannot set it through the browser client either.
- Set from the admin campaign page (`components/admin/BudgetRatioCard.tsx`) through `setBudgetRatio` (server action): `requireAdmin()`, `cleanBudgetRatio`, needs a budget cap, writes with the service client, logs `campaign.budget_ratio_change`, revalidates the dashboard.
- It is **not** on the brand form. The admin campaign page itself stays in real dollars.

## Surfaces that show the preview (admin viewer only)
Campaign card tile (`$2,000 · 1:20 preview`), pop-up, campaign page facts tile (`admin preview 1:20 (real $100)`), and the bar (`Admin preview 1:20. Real budget $100.`). The older "paid to clippers so far" line in the pop-up is hidden whenever the bar or a preview is on, so a multiplied and a real figure never sit side by side.

## Isolation from money
A source test asserts these files never mention the ratio: `campaign-limits`, `brand-spend`, `payout-math`, `payout-request`, `payout-owed`, `payout-views`, `campaign-overview`, `earned-totals`. Payouts, the daily budget check, brand balances and admin stats keep using real numbers. The ratio exists only in `lib/budget-display.ts`, the `db.ts` read path, the admin action and the display components.

## Architecture review
- **One seam.** Display scaling lives in one module with one entry point (`forViewer`) and one gate. Components read `ratioPreview`; none of them multiplies anything.
- **Cache safety.** Public pages are ISR (300 s) and read with no cookies, so an admin-scaled number can never be cached into a public page. `withoutMoney` also clears the ratio fields as a second guard.
- **Failure mode.** If the admin check fails or throws, the viewer is treated as a non-admin and sees real numbers.
- **Cost.** One extra session lookup per campaign list, already needed elsewhere. No extra database query for non-admins beyond the new column.

## Checks
- `tests/budget-display.test.ts`: gate, scaling, cents rounding, no mutation, non-admin gets real numbers and no ratio, public pages never carry it, the validation range, the isolation grep, `setBudgetRatio` calls `requireAdmin`, and the migration contains the lock.
- `tests/budget-progress.test.ts`: pop-up old line hidden when bar or preview is on.
- 542/542 tests and `tsc` clean. Visual check done with demo data (card, pop-up, page).

## Known limits (reviewed, accepted for a preview)
- **Mixed figures for an admin.** The scaled bar and budget tile sit above figures that are still real (top earners in the pop-up, clip and payout figures on the campaign page). Every scaled figure is tagged as a preview, and the real budget is printed next to it.
- **Paid line.** With a ratio set, the pop-up's older "paid to clippers so far" line is hidden even when the brand's bar is off, so a scaled cap never sits next to a real paid figure.
- **Stored value readable.** The campaigns table is publicly readable (migration 021 policy), so the ratio number itself (not any scaled money) can be read through the API like every other column. It is not a secret, and it changes nothing a viewer sees. Fixing it would mean a column-level grant, a separate change.
- **Removing the cap** leaves the stored ratio in place; `hasBudgetRatio` ignores it without a cap, so nothing is shown.
- **Callers.** For an admin, `getCampaign` and `getCampaigns` return a scaled `budgetCap`. Today's callers (dashboard, public profile, Discord bot) never use it for money, and the Discord bot read goes through `forViewer(…, false)`. A test keeps the money files from reading the ratio, but a new caller must not use `budgetCap` for money.
- `lib/admin-actions.ts` was already over the 800-line ceiling (about 1,720 lines); this change adds about 30. Splitting that file is a separate refactor.

## Open questions
1. Is an admin-only preview enough for the owner's testing, or is something else needed (for example a "view as clipper" admin tool)?
2. Run migration 046 on production before deploying; deploying first would make the new `budget_display_ratio` select fail.
