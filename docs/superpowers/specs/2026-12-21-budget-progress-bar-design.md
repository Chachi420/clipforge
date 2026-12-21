# Budget progress bar on campaigns

Status: built on branch feat/budget-progress-bar, 21 Dec 2026. Not merged. Run migration 045 before deploying.

## Why
Clippers should see that a campaign is active and paying, and how much budget is left, before they put work into it.

## What it shows
| Where | Shows |
|---|---|
| Signed-in: cards, pop-up, campaign page | `$1,400 paid to clippers of $2,000`, 70%, bar |
| Public: /campaigns, /clipping-jobs-india | `Budget used`, 70%, bar. No dollar amounts |

The brand turns it on per campaign (create form or Settings). It is off by default and needs a budget cap. Ended campaigns keep their existing display.

## Decisions
- **Asked for by the owner:** a bar of money against the total budget, visible to everyone, based on estimated earnings, updated by "Refresh views now", with no effect on the calculations.
- **Real amounts only, no multiplier.** The first idea was a brand-set ratio (1:20 shows a $100 budget as $2,000 and multiplies earnings). Not built: clippers would decide whether to work based on money that doesn't exist. The bar fills the same either way.
- **Wording: "paid to clippers".** The owner chose it, since it is money the owner pays clippers. The number is what clippers have earned so far (requested, paid and not yet requested), so part of it may not have been sent yet. The pop-up's older "paid to clippers so far" line is hidden when the bar is on, so two different paid figures never sit side by side.
- **Percent always visible,** not on hover: phones have no hover.
- **Public pages show the percent only.** Rates and budgets are for signed-in clippers (rule of 20 Dec). `withoutMoney()` removes the dollars on the server.

## How it works
- `campaigns.show_budget_progress` (045) is the switch.
- Earned = `campaign_committed` (033): requested, paid, and earned but not yet requested. The budget check pauses campaigns on the same number, so the two always agree.
- `campaigns_earned(ids)` returns a whole list in one call. No call is made when no listed campaign uses the bar.
- "Refresh views now" recalculates the saved totals of active campaigns after the scan. It never pauses a campaign; the daily check (04:00 UTC) does.
- Public pages are cached for 5 minutes; the refresh button clears that cache.
- A failed read shows no bar, never 0%.

## Limits accepted
- Earned can pass the budget by the views gained between two daily checks. The bar then stops at 100% and the text shows the real amount.
- Percent rounds down, so 100% means used up. Anything earned shows at least 1%.
- The saved totals are also used by the brand balance and budget checks. The refresh button brings them up to date sooner; it does not change how they are calculated.

## Approaches considered
- Add up payouts and views for each card: rejected, one heavy read per card.
- Save the percent on the campaign: rejected, a second copy that can go stale.
- Read the saved totals with one call per list: chosen.
