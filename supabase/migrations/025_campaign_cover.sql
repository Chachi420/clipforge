-- 025: cover image link for campaign cards and the campaign overlay.
--
-- Brands paste an https link in the create / settings forms (same pattern as
-- brands.logo_url). Cards fall back to the brand mark when it's empty.
--
-- RUN THIS IN THE SQL EDITOR BEFORE DEPLOYING the code that writes it.
-- The app only sends cover_url when a brand fills it in, but the edit form
-- would fail for anyone who does until this column exists.
--
-- Additive only. Safe to re-run.

alter table campaigns add column if not exists cover_url text;
