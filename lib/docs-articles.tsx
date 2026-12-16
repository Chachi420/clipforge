import type { ReactNode } from "react";

export type DocsSection = {
  title: string;
  articles: { slug: string; title: string }[];
};

export type DocsArticle = {
  slug: string;
  section: string;
  title: string;
  /** Meta description: the article's answer in one or two sentences. */
  description: string;
  body: ReactNode;
};

const h2 = "mt-8 text-xl font-bold text-ink";
const p = "mt-3 leading-relaxed text-ink-soft";
const ul = "mt-3 list-disc space-y-2 pl-6 text-ink-soft marker:text-electric-deep";
const ol = "mt-3 list-decimal space-y-2 pl-6 text-ink-soft marker:font-bold marker:text-electric-deep";
const strong = "text-ink";

export const DOCS_NAV: DocsSection[] = [
  {
    title: "Getting Started",
    articles: [
      { slug: "welcome", title: "Welcome to Wondeed" },
      { slug: "quickstart", title: "Quickstart: first payout" },
    ],
  },
  {
    title: "Accounts",
    articles: [{ slug: "connecting-verifying", title: "Connecting & verifying accounts" }],
  },
  {
    title: "Campaigns",
    articles: [{ slug: "browsing-campaigns", title: "Browsing & joining campaigns" }],
  },
  {
    title: "Clips",
    articles: [
      { slug: "submit-a-clip", title: "Submit a clip" },
      { slug: "tracking-views", title: "Tracking & view verification" },
    ],
  },
  {
    title: "Rules",
    articles: [{ slug: "campaign-rules", title: "Campaign rules" }],
  },
  {
    title: "Payments",
    articles: [{ slug: "payouts", title: "How payouts work" }],
  },
  {
    title: "Teams",
    articles: [{ slug: "teams", title: "Teams" }],
  },
  {
    title: "Settings",
    articles: [{ slug: "settings", title: "Profile & public page" }],
  },
];

export const DOCS_ARTICLES: DocsArticle[] = [
  {
    slug: "welcome",
    section: "Getting Started",
    title: "Welcome to Wondeed",
    description: "Wondeed is a pay-per-view clipping marketplace: brands run campaigns, clippers post short videos and earn for every verified view.",
    body: (
      <>
        <p className={p}>
          Wondeed is a two-sided marketplace: brands run pay-per-view campaigns, and
          clippers post short videos about those campaigns on TikTok, Instagram Reels,
          and YouTube Shorts. Clippers earn for every verified view their clips get, and
          there is no follower minimum (a campaign can set its own).
        </p>
        <h2 className={h2}>How it fits together</h2>
        <ul className={ul}>
          <li>
            <strong className={strong}>Campaigns</strong> — set by brands (or admins).
            Each shows its rate per 100K views, accepted platforms, view thresholds, and
            bounties.
          </li>
          <li>
            <strong className={strong}>Accounts</strong> — the pages you post from, added
            when we approve a clip and listed on your Clips page. Verifying one with a bio code is optional.
          </li>
          <li>
            <strong className={strong}>Clips</strong> — your submitted posts. Views are
            re-scanned periodically and earnings accrue per campaign terms.
          </li>
          <li>
            <strong className={strong}>Payments</strong> — request a payout once you have $10. We
            review it and send the money within 24 hours.
          </li>
        </ul>
        <h2 className={h2}>Where to go next</h2>
        <p className={p}>
          New here? Start with the <strong className={strong}>Quickstart</strong> guide
          to reach your first payout, then read{" "}
          <strong className={strong}>Submit a clip</strong> to see how review works.
        </p>
      </>
    ),
  },
  {
    slug: "quickstart",
    section: "Getting Started",
    title: "Quickstart: first payout",
    description: "How to get your first Wondeed payout: sign up, join a campaign, post and submit a clip, and add a payout method.",
    body: (
      <>
        <p className={p}>
          Four steps stand between you and your first payout. Most clippers complete the
          setup in under half an hour; the posting is the ongoing work.
        </p>
        <ol className={ol}>
          <li>
            <strong className={strong}>Sign in with Google.</strong> Head to the login
            page and sign in with your Google account, then connect your Discord when we ask. You need
            Discord connected before you can post clips. No fees, no application.
          </li>
          <li>
            <strong className={strong}>Join a campaign.</strong> Browse campaigns, check
            the rate per 100K views and the brief, and join one that fits your accounts.
          </li>
          <li>
            <strong className={strong}>Post and submit.</strong> Publish your clip, then
            paste the post URL into Wondeed. Our team reviews and
            verifies it within 24 hours. There is no account to verify first.
          </li>
          <li>
            <strong className={strong}>Add a payout method.</strong> In Payments, add
            UPI, PayPal or a crypto wallet (USDC/USDT). You need one before you can request
            a payout.
          </li>
        </ol>
        <p className={p}>
          Views are re-scanned on a schedule, so earnings may take a day to appear after
          you submit. Keep submitted posts public until your views have been paid for.
        </p>
      </>
    ),
  },
  {
    slug: "connecting-verifying",
    section: "Accounts",
    title: "Connecting & verifying accounts",
    description: "Verifying a TikTok, Instagram or YouTube account on Wondeed is optional. How the bio code works and what a verified account unlocks.",
    body: (
      <>
        <p className={p}>
          You can submit clips without verifying an account. We read the page from your
          link, and once our team approves the clip, that page is added to your Accounts
          as <strong className={strong}>Approved</strong>. Verifying goes one step further:
          it proves you control the account, so its followers count for campaigns with a
          follower minimum and for bonus rates.
        </p>
        <h2 className={h2}>How verification works</h2>
        <ol className={ol}>
          <li>
            In the dashboard, open <strong className={strong}>Clips</strong>. Under{" "}
            <strong className={strong}>Your accounts</strong>, add a social account (TikTok, Instagram, or YouTube) with its handle or URL.
          </li>
          <li>
            Wondeed issues a <strong className={strong}>unique verification code</strong>{" "}
            for that account.
          </li>
          <li>
            Put the code in the account&apos;s <strong className={strong}>bio</strong>{" "}
            (profile description). It can sit alongside your normal bio text.
          </li>
          <li>
            The verification checker looks for the code in your bio.
          </li>
          <li>
            Once the code is found, the account status flips to{" "}
            <strong className={strong}>Verified</strong>. You can remove the code from your
            bio afterward, though leaving it is harmless.
          </li>
        </ol>
        <h2 className={h2}>Rules that matter</h2>
        <ul className={ul}>
          <li>Each verification code is unique to one account — don&apos;t reuse codes across accounts.</li>
          <li>Once you verify an account, no other clipper can submit its posts.</li>
          <li>There is no follower minimum to verify an account. A campaign can set its own, shown before you join.</li>
          <li>You can connect multiple accounts across platforms; verify each one separately.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "browsing-campaigns",
    section: "Campaigns",
    title: "Browsing & joining campaigns",
    description: "How to find and join a Wondeed campaign: the rate per 100K views, accepted platforms, view thresholds and rules on each campaign card.",
    body: (
      <>
        <p className={p}>
          The Campaigns page in your dashboard lists every live campaign you&apos;re
          eligible for. Each campaign card shows the information you need to decide in
          seconds.
        </p>
        <h2 className={h2}>What to check before joining</h2>
        <ul className={ul}>
          <li>
            <strong className={strong}>Rate per 100K views</strong> — what each block of
            verified views pays. Higher isn&apos;t automatically better; compare against
            the view threshold.
          </li>
          <li>
            <strong className={strong}>Accepted platforms</strong> — only submit clips
            posted on the listed platforms, from your own accounts.
          </li>
          <li>
            <strong className={strong}>Minimum view threshold</strong> — a clip starts
            earning only after it passes this many views.
          </li>
          <li>
            <strong className={strong}>Bounties</strong> — flat bonuses for milestones
            like the week&apos;s top clip or hitting a view milestone.
          </li>
          <li>
            <strong className={strong}>The brief</strong> — what to show, what to say,
            required hashtags or mentions, and anything banned. Read it before filming.
          </li>
        </ul>
        <h2 className={h2}>Joining</h2>
        <p className={p}>
          Joining is one tap and free — you can be in multiple campaigns at once. After
          joining, the campaign appears in your dashboard with its brief and a submit
          box for clip URLs. There&apos;s no penalty for joining and posting nothing,
          but focus beats sprawl: two or three campaigns you post for consistently will
          outperform ten you joined and forgot.
        </p>
      </>
    ),
  },
  {
    slug: "submit-a-clip",
    section: "Clips",
    title: "Submit a clip",
    description: "How to submit a clip on Wondeed: post it from your own account, paste the link within 24 hours, and wait for our team to approve it.",
    body: (
      <>
        <p className={p}>
          Submitting a clip tells Wondeed to start tracking a post&apos;s views. The
          flow is deliberately simple: paste the URL, and the system handles the rest.
        </p>
        <h2 className={h2}>The submission flow</h2>
        <ol className={ol}>
          <li>Post your clip on the platform, from an account you own or run.</li>
          <li>Submit it within 24 hours of posting. Older posts are held for review and don&apos;t earn until an admin approves them.</li>
          <li>Copy the post&apos;s URL (the share link from the app works).</li>
          <li>
            In the dashboard, open the campaign and paste the URL into the submit box.
          </li>
          <li>
            Wondeed reads the page name from the post. Our team reviews and verifies the
            link within 24 hours.
          </li>
          <li>
            The clip shows as <strong className={strong}>In review</strong> on your Clips
            page, then <strong className={strong}>Approved</strong> once it passes. If a clip
            is flagged, open it to see the reason; flagged clips aren&apos;t counted for pay.
          </li>
        </ol>
        <h2 className={h2}>Avoiding rejections</h2>
        <ul className={ul}>
          <li>Submit only posts from accounts you own or run.</li>
          <li>Match the campaign&apos;s accepted platforms — a TikTok URL won&apos;t count for a Reels-only campaign.</li>
          <li>Don&apos;t submit the same URL to two campaigns.</li>
          <li>Keep the post public. Deleted or privatized posts can&apos;t be verified and won&apos;t earn.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "tracking-views",
    section: "Clips",
    title: "Tracking & view verification",
    description: "How Wondeed counts views: clips are re-scanned about once a day, from YouTube's official API or the public Instagram or TikTok post.",
    body: (
      <>
        <p className={p}>
          After you submit a clip, Wondeed re-scans its view count on a schedule —
          roughly daily — and records each reading. Your earnings for the clip are
          calculated from these verified readings, not from the number you see in the
          social app.
        </p>
        <h2 className={h2}>How view counts are verified</h2>
        <p className={p}>
          Where a platform offers an official API (YouTube does), view counts are pulled
          directly and recorded as snapshots over time. Instagram and TikTok counts are
          read from the public post, so a count can lag or briefly fail. Views are never
          estimated: what you see in your dashboard is what was actually observed.
        </p>
        <h2 className={h2}>Clip statuses</h2>
        <ul className={ul}>
          <li>
            <strong className={strong}>In review</strong> — our team is checking the clip.
            We review every clip within 24 hours.
          </li>
          <li>
            <strong className={strong}>Approved</strong> — the clip passed review. It is
            scanned once a day and its views count.
          </li>
          <li>
            <strong className={strong}>Flagged</strong> — something looks wrong, so the clip
            isn&apos;t counted for pay. Open it to see the reason.
          </li>
          <li>
            <strong className={strong}>Not approved</strong> — the clip was turned down and
            won&apos;t earn.
          </li>
        </ul>
        <h2 className={h2}>What to expect</h2>
        <ul className={ul}>
          <li>New submissions can take up to a day to show their first verified reading.</li>
          <li>View counts update in steps, not live — check back after the next scan cycle.</li>
          <li>Earnings only start once a clip passes the campaign&apos;s minimum view threshold.</li>
          <li>Keep every submitted post public until you have been paid for its views.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "campaign-rules",
    section: "Rules",
    title: "Campaign rules",
    description: "The rules for every Wondeed campaign: which clips and accounts qualify, what counts as a verified view, and what gets an account banned.",
    body: (
      <>
        <p className={p}>
          These rules apply to every campaign on Wondeed. Our team
          reviews every clip before it can earn.
        </p>
        <h2 className={h2}>Your clips</h2>
        <ul className={ul}>
          <li>
            Every clip URL you submit must be posted from an account you own or run.
            Posts from an account another clipper has verified are refused.
          </li>
          <li>
            Post the clip on the platform first, then paste the link. We read
            view counts from the platform itself — screenshots and estimates
            don&apos;t count.
          </li>
          <li>
            Keep submitted posts public until you&apos;ve been paid. Views can&apos;t
            be verified on posts the scanner can&apos;t see, and unverifiable
            views don&apos;t earn.
          </li>
          <li>
            Only submit clips you made. Re-uploading someone else&apos;s content
            gets the clip rejected and can get your account banned.
          </li>
        </ul>
        <h2 className={h2}>Your accounts</h2>
        <ul className={ul}>
          <li>
            Each verification code is unique to one account — don&apos;t reuse
            codes across accounts.
          </li>
          <li>
            You can connect multiple accounts across platforms. Verifying them is
            optional, and each one is verified separately.
          </li>
        </ul>
        <h2 className={h2}>Views and earnings</h2>
        <ul className={ul}>
          <li>
            Only genuine, organically served views count. Bought, botted, or
            otherwise fake engagement doesn&apos;t earn, and faking it can get
            your account banned.
          </li>
          <li>
            Campaigns may set a minimum view threshold per clip. A clip starts
            earning only after it passes that threshold.
          </li>
          <li>
            Earnings are calculated from verified views when you request a payout, and
            every payout goes through admin review before money moves.
          </li>
        </ul>
        <h2 className={h2}>Campaigns</h2>
        <ul className={ul}>
          <li>
            Every brand campaign is reviewed by our team before it goes live.
            The rate, platforms, and rules you see on a campaign page are the
            terms you&apos;re paid on.
          </li>
          <li>
            Brands set budget caps. When a check finds a campaign at its cap, it stops
            accruing — your existing verified views are unaffected.
          </li>
        </ul>
      </>
    ),
  },
  {
    slug: "payouts",
    section: "Payments",
    title: "How payouts work",
    description: "Request a Wondeed payout any time you have at least $10. We review it and send the money within 24 hours by UPI, PayPal, USDC or USDT.",
    body: (
      <>
        <p className={p}>
          Request a payout whenever you have at least $10. We review it and send the
          money within 24 hours. Add your payout method first — a request needs one.
        </p>
        <h2 className={h2}>Supported payout methods</h2>
        <ul className={ul}>
          <li>
            <strong className={strong}>UPI</strong> — add your UPI ID in the Payments
            page.
          </li>
          <li>
            <strong className={strong}>PayPal</strong> — add the email on your PayPal
            account in the Payments page.
          </li>
          <li>
            <strong className={strong}>Crypto (USDC / USDT)</strong> — add a wallet
            address. Double-check the address and network before saving; crypto payouts
            can&apos;t be reversed.
          </li>
        </ul>
        <h2 className={h2}>How a payout works</h2>
        <ol className={ol}>
          <li>Your clips earn as verified views come in, checked once a day.</li>
          <li>Press Request payout on your dashboard or the Payments page.</li>
          <li>An admin checks the request for invalid views or policy issues, then sends the money.</li>
          <li>Your Payments page shows the request, where it was sent and its status.</li>
        </ol>
        <h2 className={h2}>Good to know</h2>
        <ul className={ul}>
          <li>The minimum is $10 across all your campaigns; a smaller balance stays until you reach it.</li>
          <li>You can have one request waiting at a time.</li>
          <li>Keep submitted posts public until you&apos;ve been paid — views can&apos;t be verified on posts the scanner can&apos;t see.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "teams",
    section: "Teams",
    title: "Teams",
    description: "Teams let clippers organize under a captain who shares what is working. Joining a team is optional and never reduces your pay.",
    body: (
      <>
        <p className={p}>
          Teams let clippers organize under a captain — often an experienced clipper who
          shares what&apos;s working: which hooks are landing, which campaigns are paying
          reliably, which trends to ride. Joining a team is optional and never reduces
          your pay.
        </p>
        <h2 className={h2}>Joining and leaving</h2>
        <ul className={ul}>
          <li>Browse teams in the dashboard and request to join, or join via a captain&apos;s invite link.</li>
          <li>You can leave a team at any time from the Teams page.</li>
          <li>Earnings you made while on a team stay yours.</li>
        </ul>
        <h2 className={h2}>Running a team</h2>
        <p className={p}>
          Captains who consistently help their members earn tend to grow the fastest —
          active guidance (feedback on hooks, campaign picks, posting cadence) is what
          keeps members around. If you want to start a team, a track record of your own
          verified earnings is the best recruiting pitch you have.
        </p>
      </>
    ),
  },
  {
    slug: "settings",
    section: "Settings",
    title: "Profile & public page",
    description: "How to update your Wondeed profile details, your public clipper page and your session from the Settings page.",
    body: (
      <>
        <p className={p}>
          Your Settings page controls your profile details, your public clipper page,
          and your session. Everything here is self-serve.
        </p>
        <h2 className={h2}>Profile</h2>
        <ul className={ul}>
          <li>Update your display name and avatar — this is what brands and other clippers see.</li>
          <li>Your login email is managed through your Google account and can&apos;t be changed here.</li>
        </ul>
        <h2 className={h2}>Public profile toggle</h2>
        <p className={p}>
          Every clipper gets a public profile page showing their verified accounts and
          performance. The <strong className={strong}>public toggle</strong> controls
          whether that page is visible to anyone with the link. Turn it off and your
          page returns a not-found; your dashboard, earnings, and payouts are unaffected.
          Turn it on when you want to share your profile — for example, when applying to
          a team or showing a brand your track record.
        </p>
        <h2 className={h2}>Signing out</h2>
        <p className={p}>
          Use the sign-out option in Settings to end your session on the current device.
          If you signed in on a shared computer, sign out when you&apos;re done — your
          clips keep tracking and your earnings keep accruing while you&apos;re logged
          out.
        </p>
      </>
    ),
  },
];

export function getDocsArticle(slug: string): DocsArticle | undefined {
  return DOCS_ARTICLES.find((a) => a.slug === slug);
}

export function getAllDocsSlugs(): string[] {
  return DOCS_ARTICLES.map((a) => a.slug);
}
