"use client";
import { DEFAULT_MAX_PAID_VIEWS, formatViewCap } from "@/lib/view-cap";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, FieldGroup, inputCls, chipStateCls } from "@/components/ui";
import { createCampaignBrief, type CampaignBriefInput } from "@/lib/brand-actions";
import { CONNECTABLE_PLATFORMS, PLATFORM_LABELS, type Platform, type PayoutMethod } from "@/lib/types";
import PayoutMethodsField from "./PayoutMethodsField";
import { DEFAULT_PAYOUT_METHODS } from "@/lib/campaign-payout-methods";
import EligibilitySection, {
  emptyEligibility,
  visibilityError,
  visibilityValue,
  type EligibilityState,
} from "./EligibilitySection";
import BudgetProgressField from "./BudgetProgressField";
import { hasBudget, wantsBudgetProgress } from "@/lib/budget-progress";
import CoverUrlField from "./CoverUrlField";
import ContentRequirementsSection, { emptyContentRequirements, type ContentRequirementsState } from "./ContentRequirementsSection";
import { call } from "@/lib/action-result";

const CATEGORIES = ["Music", "Lifestyle", "Tech", "Education", "Other"] as const;
const TYPES: { value: CampaignBriefInput["type"]; label: string }[] = [
  { value: "per_view", label: "Pay per view" },
  { value: "bounty", label: "Bounty" },
  // 'pot' payout_mode stays in the schema for legacy rows but is no longer
  // offered at brief creation — only payrate can be selected.
];

export default function CampaignBriefForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [category, setCategory] = useState<string>("Music");
  const [type, setType] = useState<CampaignBriefInput["type"]>("per_view");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [ratePer100k, setRatePer100k] = useState("");
  const [budgetCap, setBudgetCap] = useState("");
  const [showBudgetProgress, setShowBudgetProgress] = useState(false);
  const [durationMode, setDurationMode] = useState<"deadline" | "budget">("deadline");
  const [daysLeft, setDaysLeft] = useState("30");
  const [minViewsPerPost, setMinViewsPerPost] = useState("1000");
  const [minViewsTotal, setMinViewsTotal] = useState("");
  const [maxPaidViews, setMaxPaidViews] = useState(formatViewCap(DEFAULT_MAX_PAID_VIEWS));
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>(DEFAULT_PAYOUT_METHODS);
  const [rules, setRules] = useState("");
  const [eligibility, setEligibility] = useState<EligibilityState>(emptyEligibility);
  const [content, setContent] = useState<ContentRequirementsState>(emptyContentRequirements);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function togglePlatform(p: Platform) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const n = name.trim();
    if (n.length < 3) return setError("Give the campaign a name (3+ characters).");
    const rate = Number(ratePer100k);
    if (!(rate > 0)) return setError("Set a rate per 100k views (USD).");
    if (platforms.length === 0) return setError("Pick at least one platform.");
    if (payoutMethods.length === 0) return setError("Pick at least one payout method.");
    if (eligibility.type === "followers" && !(Number(eligibility.minFollowers) > 0))
      return setError("Set a minimum follower count.");
    const visibilityProblem = visibilityError(eligibility);
    if (visibilityProblem) return setError(visibilityProblem);
    if (eligibility.type === "engagement" && !(Number(eligibility.minAvgViews) > 0))
      return setError("Set a minimum average view count.");
    if (content.promoFormats.length === 0)
      return setError("Pick at least one promotion format.");
    for (const t of eligibility.rateTiers) {
      if (!(t.minFollowers > 0) || !(t.multiplier >= 1))
        return setError("Rate tiers need a follower count and a multiplier of 1 or more.");
    }

    setSubmitting(true);
    try {
      const { slug } = await call(createCampaignBrief({
        name: n,
        coverUrl: coverUrl.trim() || null,
        category,
        type,
        platforms,
        ratePer100k: rate,
        budgetCap: budgetCap.trim() === "" ? null : Number(budgetCap) || null,
        showBudgetProgress: wantsBudgetProgress(showBudgetProgress, budgetCap),
        durationMode,
        daysLeft: Number(daysLeft) || 30,
        minViewsPerPost: Number(minViewsPerPost) || 0,
        minViewsTotal: Number(minViewsTotal) || 0,
        maxPaidViews: maxPaidViews.trim(),
        payoutMethods,
        rules: rules.trim(),
        eligibilityType: eligibility.type,
        minFollowers: eligibility.type === "followers" ? Number(eligibility.minFollowers) : null,
        minAvgViews: eligibility.type === "engagement" ? Number(eligibility.minAvgViews) : null,
        rateTiers: eligibility.rateTiers,
        visibilityMinFollowers: visibilityValue(eligibility),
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
      }));
      router.push(`/brand/campaigns/${slug}`);
    } catch (e: any) {
      setError(e.message ?? "Failed to submit the brief.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && (
        <p className="mb-5 rounded-md bg-status-error/10 px-4 py-2.5 text-sm text-status-error">{error}</p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Basics */}
        <Card className="space-y-5 p-6">
          <Field label="Campaign name">
            <input
              className={inputCls}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Summer Drop — new single"
            />
          </Field>
          <CoverUrlField value={coverUrl} onChange={setCoverUrl} />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Category">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-surface">
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <PayoutMethodsField value={payoutMethods} onChange={setPayoutMethods} />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <FieldGroup label="Campaign type">
              <div className="flex flex-wrap gap-2">
                {TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setType(t.value)}
                    className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${chipStateCls(type === t.value)}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </FieldGroup>

            <FieldGroup label="Platforms">
              <div className="flex flex-wrap gap-2">
                {CONNECTABLE_PLATFORMS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePlatform(p)}
                    aria-pressed={platforms.includes(p)}
                    className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${chipStateCls(platforms.includes(p))}`}
                  >
                    {PLATFORM_LABELS[p]}
                  </button>
                ))}
              </div>
            </FieldGroup>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Rate per 100k views (USD)">
              <input
                className={inputCls}
                type="number"
                min="0"
                step="any"
                value={ratePer100k}
                onChange={(e) => setRatePer100k(e.target.value)}
                placeholder="e.g. 25"
              />
            </Field>
            <Field label="Budget cap (USD, optional)">
              <input
                className={inputCls}
                type="number"
                min="0"
                step="any"
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                placeholder="No cap"
              />
            </Field>
          </div>
          <BudgetProgressField checked={showBudgetProgress} onChange={setShowBudgetProgress} hasBudget={hasBudget(budgetCap)} />
        </Card>

        {/* Timing & rules */}
        <Card className="space-y-5 p-6">
          <FieldGroup label="Campaign ends by">
            <div className="flex gap-2">
              {(["deadline", "budget"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMode(m)}
                  className={`flex-1 rounded-xl border px-4 py-2 text-sm font-semibold transition ${chipStateCls(durationMode === m)}`}
                >
                  {m === "deadline" ? "Deadline" : "Budget runs out"}
                </button>
              ))}
            </div>
          </FieldGroup>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <Field label="Days left">
              <input
                className={inputCls}
                type="number"
                min="1"
                max="365"
                value={daysLeft}
                onChange={(e) => setDaysLeft(e.target.value)}
              />
            </Field>
            <Field label="Min views per post">
              <input
                className={inputCls}
                type="number"
                min="0"
                value={minViewsPerPost}
                onChange={(e) => setMinViewsPerPost(e.target.value)}
              />
            </Field>
            <Field label="Min views total">
              <input
                className={inputCls}
                type="number"
                min="0"
                value={minViewsTotal}
                onChange={(e) => setMinViewsTotal(e.target.value)}
                placeholder="None"
              />
            </Field>
            <Field label="Max paid views per post">
              <input
                className={inputCls}
                type="text"
                inputMode="text"
                value={maxPaidViews}
                onChange={(e) => setMaxPaidViews(e.target.value)}
                placeholder="e.g. 1M or 200K"
              />
              <span className="mt-1 block text-xs text-ink-faint">
                Each post is paid for up to this many views. Views above it earn nothing. You can change it later.
              </span>
            </Field>
          </div>

          <Field label="Rules & requirements">
            <textarea
              className={`${inputCls} min-h-[110px] resize-y`}
              value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="What should clippers know? (content rules, sound, posting cadence, do's and don'ts…)"
              />
            </Field>
          </Card>

          <Card className="p-6 lg:col-span-2">
            <EligibilitySection value={eligibility} onChange={setEligibility} />
          </Card>

          <Card className="p-6 lg:col-span-2">
            <ContentRequirementsSection value={content} onChange={setContent} />
          </Card>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-faint">
            Submitted as a draft — it goes live only after our team approves it.
          </p>
          <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
            {submitting ? "Submitting…" : "Submit brief"}
          </Button>
        </div>
    </form>
  );
}
