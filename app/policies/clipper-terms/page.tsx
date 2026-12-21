import type { Metadata } from "next";
import { h2Cls, pCls, listCls } from "../styles";

export const metadata: Metadata = {
  title: "Clipper Terms — Wondeed",
  description: "The terms for clippers earning on Wondeed: verification, content rules, and payouts.",
  alternates: { canonical: "/policies/clipper-terms" },
};

export default function ClipperTermsPage() {
  return (
    <article>
      <h1 className="display text-4xl">Clipper Terms</h1>
      <p className="mt-3 text-sm text-ink-faint">Last updated: December 2026 · Beta terms</p>
      <p className={pCls}>
        These terms apply to everyone earning as a clipper on Wondeed, on top of the
        general Terms of Service.
      </p>

      <h2 className={h2Cls}>1. Who can join</h2>
      <p className={pCls}>
        Anyone of eligible age with at least one qualifying social account can become a
        clipper. You join campaigns voluntarily, and each campaign&apos;s brief — rate per
        100K views, content guidelines, and deadlines — is the agreement for that campaign.
      </p>

      <h2 className={h2Cls}>2. Account verification</h2>
      <p className={pCls}>You can submit clips without verifying an account first:</p>
      <ul className={listCls}>
        <li>Only submit clips posted from accounts you own or run. We read the account from each link and check it before approving the clip.</li>
        <li>Once we approve a clip, the account it came from is added to your Accounts.</li>
        <li>Verifying an account is optional: place its unique code in that account&apos;s bio and our checker confirms it. Only verified accounts count for campaigns with a follower minimum and for bonus rates.</li>
        <li>Posts from an account another clipper has verified are refused.</li>
        <li>A flagged clip is not counted for pay. We show you the reason.</li>
      </ul>

      <h2 className={h2Cls}>3. Content rules</h2>
      <ul className={listCls}>
        <li>Only submit original edits you made. Re-uploading other creators&apos; clips is prohibited.</li>
        <li>Follow each campaign&apos;s creative brief and content guidelines.</li>
        <li>Keep submitted posts public until you&apos;ve been paid — private or deleted posts can&apos;t be verified, and the earnings may be lost.</li>
        <li>Don&apos;t post content that is unlawful, hateful, or violates the platform&apos;s own rules.</li>
      </ul>

      <h2 className={h2Cls}>4. View verification &amp; anti-fraud</h2>
      <p className={pCls}>
        Earnings are based on verified views only. YouTube views come from
        YouTube&apos;s official API; Instagram and TikTok views are read from the public
        post. Views are never fabricated or estimated. Bot engagement, purchased views, engagement pods, or
        any artificial inflation is fraud: it leads to an immediate ban and forfeiture of
        all associated earnings.
      </p>

      <h2 className={h2Cls}>5. Payouts</h2>
      <ul className={listCls}>
        <li>You earn the campaign&apos;s stated rate per 100K verified views.</li>
        <li>A campaign can limit how many views one post is paid for. The limit is in the campaign brief, and views above it earn nothing.</li>
        <li>Once you have at least $10, you can request a payout at any time.</li>
        <li>We review every request and send the money within 24 hours, unless it is held for a fraud investigation.</li>
        <li>Payouts may be held while fraud is investigated; fraudulent earnings are forfeited.</li>
      </ul>

      <h2 className={h2Cls}>6. Team commissions</h2>
      <p className={pCls}>
        Team commissions aren&apos;t live yet. Teams exist for organizing clippers,
        and this section will be updated when commissions launch.
      </p>

      <h2 className={h2Cls}>7. Changes</h2>
      <p className={pCls}>
        As a beta product, these terms may change. We&apos;ll update the date above when
        they do; continued clipping after a change means you accept it.
      </p>
    </article>
  );
}
