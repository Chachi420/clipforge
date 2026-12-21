# Max paid views per post

Status: approved 21 Dec 2026; built on branch feat/clip-view-cap. Clippers see the cap only after joining (never on public pages or the join pop-up).

## Why
A single viral post can use up a brand's budget. Each post is paid for a limited number of views, 2,000,000 by default.

## Decided by the owner
- Views past the cap earn nothing and stop adding to the clipper's estimated amount.
- The brand sets the cap per campaign, in the create form and in Settings, and can change it while live.
- Lowering the cap keeps what clips have already earned.
- Live campaigns get the 2M cap too.
- Clippers see the cap before joining. A clip that reaches it carries a tag.

## Rule
    limit  = max(campaign cap, the clip's kept views)      no cap set: no limit
    paid   = min(views, limit)
    owed   = (paid - views already paid) / 100K x rate x multiplier
- `clips.paid_views` stores the capped number, so raising the cap later pays the difference.
- The cap counts the post's total views. A post that starts at 1.5M (submitted late) can earn on 0.5M more.
- View minimums keep using real views.
- `Owed.counted` stays raw. A new `Owed.capped` (clip id to limit) drives the tag; nothing is stored for it.

## Database (044, before deploy)
- `campaigns.max_paid_views_per_clip bigint`, null = not set, at least 1,000. Added as null, then the 2M default is set separately for new rows (adding it with a default would cap old campaigns without protecting earned views).
- `clips.cap_kept_views bigint`.
- Trigger: when the cap is lowered or first set, each clip above the new cap keeps min(latest views, old cap). It covers approved clips (tracking and flagged), so one that is flagged and later restored keeps its earnings. It locks clips in id order, and `request_payout` is redefined in 044 to lock campaigns first, so a cap change and a payout request cannot deadlock.

After deploy (044b): every campaign without a cap gets 2M, or its per-post minimum if that is higher. Then refresh `campaign_unpaid`.

## Limits accepted
- Views are read once a day. Views gained since the last reading are not kept when the cap is lowered.
- A typo that raises the cap and is then corrected leaves the higher limit on clips that had passed it, so raising asks for confirmation.

## Approaches considered
- Apply a lower cap to all unrequested views: simplest, rejected; a brand could avoid paying.
- Lower cap for new clips only: rejected; can't limit a post already going viral.
- Lower cap now, keep earned views: chosen.

## Follow-up issues
Audit log entry and clipper notification when a brand changes the cap.
