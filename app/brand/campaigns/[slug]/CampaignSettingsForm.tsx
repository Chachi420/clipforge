"use client";

import { formatViewCap, parseViewCount } from "@/lib/view-cap";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Field, inputCls } from "@/components/ui";
import { updateCampaignSettings, type CampaignSettingsPatch } from "@/lib/brand-actions";
import { getCampaignRateTiers } from "@/lib/eligibility";
import EligibilitySection, {
  emptyEligibility,
  visibilityError,
  visibilityValue,
  type EligibilityState,
} from "@/components/brand/EligibilitySection";
import ContentRequirementsSection, {
  emptyContentRequirements,
  type ContentRequirementsState,
} from "@/components/brand/ContentRequirementsSection";
import BudgetProgressField from "@/components/brand/BudgetProgressField";
import { hasBudget, wantsBudgetProgress } from "@/lib/budget-progress";
import CoverUrlField from "@/components/brand/CoverUrlField";
import PayoutMethodsField from "@/components/brand/PayoutMethodsField";
import { CONNECTABLE_PLATFORMS, PLATFORM_LABELS, type BrandCampaign, type EligibilityType, type PayoutMethod, type Platform } from "@/lib/types";
import { call } from "@/lib/action-result";


export default function CampaignSettingsForm({ campaign }: { campaign: BrandCampaign }) {
  const router = useRouter();
  const [name, setName] = useState(campaign.name);
  const [coverUrl, setCoverUrl] = useState(campaign.coverUrl ?? "");
  const [ratePer100k, setRatePer100k] = useState(String(campaign.ratePer100k));
  const isLive = campaign.status !== "pending";
  const [budgetCap, setBudgetCap] = useState(campaign.budgetCap ? String(campaign.budgetCap) : "");
  const [showBudgetProgress, setShowBudgetProgress] = useState(campaign.showBudgetProgress ?? false);
  const [minViewsPerPost, setMinViewsPerPost] = useState(String(campaign.minViewsPerPost));
  const [minViewsTotal, setMinViewsTotal] = useState(String(campaign.minViewsTotal));
  const savedCap = campaign.maxPaidViewsPerClip ?? null;
  const [maxPaidViews, setMaxPaidViews] = useState(savedCap ? formatViewCap(savedCap) : "");
  const [daysLeft, setDaysLeft] = useState(String(campaign.daysLeft));
  const [category, setCategory] = useState(campaign.category);
  const [platforms, setPlatforms] = useState<Platform[]>(
    // Old campaigns can hold X, which clippers can't post to: drop it so the
    // form only sends platforms it shows (the server rejects the rest).
    campaign.platforms.filter((p) => CONNECTABLE_PLATFORMS.includes(p)),
  );
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>(campaign.payoutMethods);
  const [rules, setRules] = useState(campaign.rules);
  const [eligibility, setEligibility] = useState<EligibilityState>({
    type: (campaign.eligibilityType ?? "open") as EligibilityType,
    minFollowers: campaign.minFollowers ? String(campaign.minFollowers) : "",
    minAvgViews: campaign.minAvgViews ? String(campaign.minAvgViews) : "",
    rateTiers: [],
    visibilityOn: Boolean(campaign.visibilityMinFollowers),
    visibilityMinFollowers: campaign.visibilityMinFollowers ? String(campaign.visibilityMinFollowers) : "",
  });
  const [content, setContent] = useState<ContentRequirementsState>({
    promoFormats: campaign.promoFormats ?? ["video"],
    aspectRatios: campaign.aspectRatios ?? ["9:16"],
    minDurationSec: campaign.minDurationSec != null ? String(campaign.minDurationSec) : "",
    maxDurationSec: campaign.maxDurationSec != null ? String(campaign.maxDurationSec) : "",
    requiredHashtags: (campaign.requiredHashtags ?? []).join(", "),
    requiredTags: (campaign.requiredTags ?? []).join(", "),
    sourceMaterialUrl: campaign.sourceMaterialUrl ?? "",
    resourceLinks: campaign.resourceLinks ?? [],
    minClipsExpected: String(campaign.minClipsExpected ?? 1),
    requiresPreapproval: campaign.requiresPreapproval ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Load existing rate tiers.
  useEffect(() => {
    getCampaignRateTiers(campaign.id)
      .then((tiers) => setEligibility((prev) => ({ ...prev, rateTiers: tiers })))
      .catch(() => {});
  }, [campaign.id]);

  function togglePlatform(p: Platform) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    if (eligibility.type === "followers" && !(Number(eligibility.minFollowers) > 0)) {
      setBusy(false);
      return setMessage({ tone: "err", text: "Set a minimum follower count." });
    }
    const visibilityProblem = visibilityError(eligibility);
    const nextVisibility = visibilityValue(eligibility);
    if (visibilityProblem) {
      setBusy(false);
      return setMessage({ tone: "err", text: visibilityProblem });
    }
    if (eligibility.type === "engagement" && !(Number(eligibility.minAvgViews) > 0)) {
      setBusy(false);
      return setMessage({ tone: "err", text: "Set a minimum average view count." });
    }
    if (content.promoFormats.length === 0) {
      setBusy(false);
      return setMessage({ tone: "err", text: "Pick at least one promotion format." });
    }
    if (payoutMethods.length === 0) {
      setBusy(false);
      return setMessage({ tone: "err", text: "Pick at least one payout method." });
    }
    // A live campaign's view minimums can only go down (migration 021).
    if (
      isLive &&
      (Number(minViewsPerPost) > campaign.minViewsPerPost || Number(minViewsTotal) > campaign.minViewsTotal)
    ) {
      setBusy(false);
      return setMessage({
        tone: "err",
        text: `This campaign is live, so view minimums can only be lowered: at most ${campaign.minViewsPerPost} per post and ${campaign.minViewsTotal} total.`,
      });
    }
    // Only sent when changed; a blank box on a campaign that has a cap is a mistake, not "no cap".
    const capText = maxPaidViews.trim();
    const parsedCap = capText === "" ? null : parseViewCount(capText);
    const capChanged = capText === "" ? savedCap !== null : parsedCap === null || parsedCap !== savedCap;
    if (capChanged) {
      if (capText === "") {
        setBusy(false);
        return setMessage({ tone: "err", text: "Write the max paid views like 1M or 200K." });
      }
      const next = parseViewCount(capText);
      if (
        savedCap && next && next > savedCap &&
        !window.confirm(`Raise the max paid views from ${formatViewCap(savedCap)} to ${formatViewCap(next)}? Posts above the old limit start earning on the extra views, and this can't be undone for views already counted.`)
      ) {
        setBusy(false);
        return;
      }
    }
    const nextProgress = wantsBudgetProgress(showBudgetProgress, budgetCap);
    const patch: CampaignSettingsPatch = {
      name,
      // Only sent when changed, so unrelated edits never touch cover_url.
      ...(coverUrl.trim() !== (campaign.coverUrl ?? "") ? { coverUrl: coverUrl.trim() || null } : {}),
      // The database locks the rate once a campaign is approved (migration
      // 021), so a live campaign never sends it: one rate edit would fail the
      // whole save.
      ...(isLive ? {} : { ratePer100k: Number(ratePer100k) }),
      budgetCap: budgetCap.trim() === "" ? null : Number(budgetCap),
      ...(nextProgress !== (campaign.showBudgetProgress ?? false) ? { showBudgetProgress: nextProgress } : {}),
      minViewsPerPost: Number(minViewsPerPost),
      minViewsTotal: Number(minViewsTotal),
      ...(capChanged ? { maxPaidViews: capText } : {}),
      platforms,
      payoutMethods,
      category,
      // Only when changed: an ended campaign (0 days) must still be able to
      // save other settings, and saving must not reopen it by accident.
      ...(Number(daysLeft) !== campaign.daysLeft ? { daysLeft: Number(daysLeft) } : {}),
      rules,
      eligibilityType: eligibility.type,
      minFollowers: eligibility.type === "followers" ? Number(eligibility.minFollowers) : null,
      minAvgViews: eligibility.type === "engagement" ? Number(eligibility.minAvgViews) : null,
      rateTiers: eligibility.rateTiers,
      // Only sent when changed, so unrelated saves never touch the column.
      ...(nextVisibility !== (campaign.visibilityMinFollowers ?? null)
        ? { visibilityMinFollowers: nextVisibility }
        : {}),
      promoFormats: content.promoFormats,
      aspectRatios: content.aspectRatios.length > 0 ? content.aspectRatios : ["9:16"],
      minDurationSec: content.minDurationSec.trim() === "" ? null : Number(content.minDurationSec) || null,
      maxDurationSec: content.maxDurationSec.trim() === "" ? null : Number(content.maxDurationSec) || null,
      requiredHashtags: content.requiredHashtags.split(",").map((s) => s.trim()).filter(Boolean),
      requiredTags: content.requiredTags.split(",").map((s) => s.trim()).filter(Boolean),
      sourceMaterialUrl: content.sourceMaterialUrl.trim() || null,
      resourceLinks: content.resourceLinks,
      minClipsExpected: Number(content.minClipsExpected) || 1,
      requiresPreapproval: content.requiresPreapproval,
    };
    try {
      await call(updateCampaignSettings(campaign.id, patch));
      setMessage({ tone: "ok", text: "Settings saved." });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "err", text: err instanceof Error ? err.message : "Could not save settings." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Campaign name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <CoverUrlField value={coverUrl} onChange={setCoverUrl} />
        </div>
        <div>
          <Field label="Rate per 100K views (USD)">
            <input
              className={isLive ? `${inputCls} cursor-not-allowed opacity-60` : inputCls}
              type="number"
              min="0.01"
              step="0.01"
              value={ratePer100k}
              onChange={(e) => setRatePer100k(e.target.value)}
              readOnly={isLive}
              aria-describedby={isLive ? "rate-locked-note" : undefined}
              required
            />
          </Field>
          {isLive && (
            <p id="rate-locked-note" className="mt-1.5 text-xs text-ink-faint">
              Locked after approval: clippers joined at this rate. Contact the team to change it.
            </p>
          )}
        </div>
        <Field label="Budget cap (USD, blank = none)">
          <input
            className={inputCls}
            type="number"
            min="1"
            step="1"
            value={budgetCap}
            onChange={(e) => setBudgetCap(e.target.value)}
            placeholder="No cap"
          />
        </Field>
        <div className="sm:col-span-2">
          <BudgetProgressField checked={showBudgetProgress} onChange={setShowBudgetProgress} hasBudget={hasBudget(budgetCap)} />
        </div>
        <Field label="Min views per post">
          <input
            className={inputCls}
            type="number"
            min="0"
            step="1"
            max={isLive ? campaign.minViewsPerPost : undefined}
            aria-describedby={isLive ? "min-views-note" : undefined}
            value={minViewsPerPost}
            onChange={(e) => setMinViewsPerPost(e.target.value)}
          />
        </Field>
        <Field label="Min total views">
          <input
            className={inputCls}
            type="number"
            min="0"
            step="1"
            max={isLive ? campaign.minViewsTotal : undefined}
            aria-describedby={isLive ? "min-views-note" : undefined}
            value={minViewsTotal}
            onChange={(e) => setMinViewsTotal(e.target.value)}
          />
        </Field>
        <Field label="Max paid views per post">
          <input
            className={inputCls}
            type="text"
            value={maxPaidViews}
            onChange={(e) => setMaxPaidViews(e.target.value)}
            placeholder="e.g. 1M or 200K"
          />
        </Field>
        <p className="-mt-3 text-xs text-ink-faint sm:col-span-2">
          Views above this earn nothing on a post. Lower it any time: posts keep the views they have already earned. Clippers see it after they join.
        </p>
        {isLive && (
          <p id="min-views-note" className="-mt-3 text-xs text-ink-faint sm:col-span-2">
            Live campaign: view minimums can only be lowered, since clippers joined under the current ones.
          </p>
        )}
        <Field label="Category">
          <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <Field label="Days left">
          <input
            className={inputCls}
            type="number"
            min={campaign.daysLeft > 0 ? 1 : 0}
            max="365"
            step="1"
            value={daysLeft}
            onChange={(e) => setDaysLeft(e.target.value)}
          />
        </Field>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
            Platforms
          </span>
          <div className="flex flex-wrap gap-3">
            {CONNECTABLE_PLATFORMS.map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={platforms.includes(p)}
                  onChange={() => togglePlatform(p)}
                  className="h-4 w-4 accent-ink"
                />
                {PLATFORM_LABELS[p]}
              </label>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <PayoutMethodsField value={payoutMethods} onChange={setPayoutMethods} />
        </div>
        <div className="sm:col-span-2">
          <Field label="Campaign rules">
            <textarea
              className={inputCls}
              rows={6}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              placeholder="Guidelines for clippers: content rules, exclusions, payout notes…"
            />
          </Field>
        </div>
        <div className="border-t border-line/10 pt-5 sm:col-span-2">
          <EligibilitySection value={eligibility} onChange={setEligibility} />
        </div>
        <div className="border-t border-line/10 pt-5 sm:col-span-2">
          <ContentRequirementsSection value={content} onChange={setContent} />
        </div>
        {message && (
          <p className={`text-sm sm:col-span-2 ${message.tone === "ok" ? "text-status-success" : "text-status-error"}`}>
            {message.text}
          </p>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
