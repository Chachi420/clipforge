import type { ReactNode } from "react";

export type BlogCategory = "Getting Started" | "Earnings" | "Platform Guides" | "Tools";

export type BlogPost = {
  slug: string;
  title: string;
  category: BlogCategory;
  readTime: string;
  /** Real dates from git history (YYYY-MM-DD). Change `updated` only when the facts or advice change. */
  published: string;
  updated?: string;
  excerpt: string;
  content: ReactNode;
};

export const BLOG_CATEGORIES: BlogCategory[] = [
  "Getting Started",
  "Earnings",
  "Platform Guides",
  "Tools",
];

const h2 = "mt-10 text-2xl font-bold text-ink";
const p = "mt-4 leading-relaxed text-ink-soft";
const ul = "mt-4 list-disc space-y-2 pl-6 text-ink-soft marker:text-electric-deep";

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "how-to-become-a-clipper",
    title: "How to Become a Clipper (and Get Your First Payout)",
    category: "Getting Started",
    readTime: "6 min read",
    published: "2026-10-08",
    updated: "2026-12-12",
    excerpt:
      "What clipping actually is, the six-step path from sign-up to payout, and why you don't need a big following — or even a computer — to start.",
    content: (
      <>
        <p className={p}>
          Clipping is simple: brands want short videos about their products on TikTok,
          Instagram Reels, and YouTube Shorts. Instead of paying influencers with big
          followings, they pay <em>clippers</em> — everyday creators — for every verified
          view their clips get. You find a campaign, post clips about it, and earn as the
          views roll in. No brand deals to negotiate, no audience required.
        </p>
        <h2 className={h2}>The path from sign-up to payout</h2>
        <p className={p}>
          On Wondeed the whole loop looks like this:
        </p>
        <ol className="mt-4 list-decimal space-y-3 pl-6 text-ink-soft marker:font-bold marker:text-electric-deep">
          <li>
            <strong className="text-ink">Sign up.</strong> Create your account with
            Google — it takes under a minute and there is no fee to join.
          </li>
          <li>
            <strong className="text-ink">Verify your accounts.</strong> Add the social
            accounts you post from (TikTok, Instagram, YouTube). Wondeed gives you a
            unique verification code to put in each account&apos;s bio; a bot checks the
            bio for the code. Once verified, the account shows as Active.
          </li>
          <li>
            <strong className="text-ink">Join a campaign.</strong> Browse live campaigns
            in the dashboard. Each one shows its rate per 100K views, the platforms it
            accepts, and any bounties — join the ones that fit your accounts.
          </li>
          <li>
            <strong className="text-ink">Post your clips.</strong> Make short videos
            about the campaign following its brief (what to show, what to say, what to
            avoid).
          </li>
          <li>
            <strong className="text-ink">Submit the URL.</strong> Paste the link to each
            published post into Wondeed. It has to come from one of your Active,
            verified accounts — links from unverified accounts are rejected automatically.
          </li>
          <li>
            <strong className="text-ink">Earn.</strong> Views are re-scanned
            periodically and your earnings climb as they come in. Request a payout once you
            have $10 and it goes out via UPI, PayPal or crypto within 24 hours, after review.
          </li>
        </ol>
        <h2 className={h2}>You don&apos;t need a big following</h2>
        <p className={p}>
          This is the part most people get wrong. You are paid per verified view, not per
          follower — a clip from a small account that the algorithm picks up can
          out-earn a clip from a large one. The bio-code check exists so brands
          know the account is real and active, not a throwaway; beyond that, it&apos;s
          the clip&apos;s performance that matters, not your follower count.
        </p>
        <h2 className={h2}>Phone-only is completely fine</h2>
        <p className={p}>
          You do not need a computer, a camera, or paid software. A phone, the free
          version of an editor like CapCut, and the social apps you already use are
          enough to produce clips that earn. Most beginners film, edit, post, and submit
          everything from one device.
        </p>
        <h2 className={h2}>What to do this week</h2>
        <ul className={ul}>
          <li>Sign in and verify at least one account so it shows as Active.</li>
          <li>Join one campaign and read its brief twice before filming.</li>
          <li>Post your first clip, submit the URL, and watch the view tracking page.</li>
          <li>Add a payout method (UPI, PayPal or crypto) now so nothing blocks your first payout.</li>
        </ul>
        <p className={p}>
          Your first clip probably won&apos;t go viral — almost nobody&apos;s does.
          Treat the first few weeks as reps: learn what hooks hold attention, which
          campaigns fit your style, and how the dashboard tracks your views. The clippers
          who stick around past the awkward first ten clips are the ones who start
          seeing real payouts.
        </p>
      </>
    ),
  },
  {
    slug: "how-much-do-clippers-make",
    title: "How Much Do Clippers Actually Make?",
    category: "Earnings",
    readTime: "7 min read",
    published: "2026-10-08",
    excerpt:
      "Real industry rate ranges per 100K views, how minimum view thresholds and bounties work, and an honest look at the timeline to your first real payout.",
    content: (
      <>
        <p className={p}>
          The honest answer: it varies enormously. Some clippers earn pocket money, some
          earn a serious side income, and a small number earn a full-time living. What
          you make depends on the campaigns you join, how many clips you post, and —
          most of all — how many views those clips get. This guide lays out the real
          mechanics so you can set expectations that match reality.
        </p>
        <h2 className={h2}>Rate tiers: what campaigns pay per 100K views</h2>
        <p className={p}>
          Wondeed campaigns price payouts per 100,000 verified views. Across the
          industry, rates tend to fall into rough bands. These are <strong className="text-ink">ranges, not promises</strong> — every
          campaign sets its own rate, and the rate is shown up front before you join:
        </p>
        <ul className={ul}>
          <li>
            <strong className="text-ink">$10–30 per 100K views — entry tier.</strong>{" "}
            High-volume campaigns from smaller brands. Easy briefs, lots of competition.
          </li>
          <li>
            <strong className="text-ink">$30–75 per 100K views — standard tier.</strong>{" "}
            The most common band. Established brands with real budgets and clear briefs.
          </li>
          <li>
            <strong className="text-ink">$75–150 per 100K views — premium tier.</strong>{" "}
            Bigger brands, stricter briefs, sometimes niche audiences or specific
            platforms.
          </li>
          <li>
            <strong className="text-ink">$150–300+ per 100K views — high-paying tier.</strong>{" "}
            Rare. Usually time-limited pushes, launches, or campaigns that need a very
            specific style of clip.
          </li>
        </ul>
        <h2 className={h2}>Minimum view thresholds</h2>
        <p className={p}>
          Most campaigns set a minimum view threshold — a clip only starts earning after
          it passes, say, 1,000 or 10,000 views. This exists because brands pay for
          reach, and a clip with 40 views delivered none. Check the threshold before you
          join: a high rate with a sky-high threshold can earn you less than a modest
          rate with a low one.
        </p>
        <h2 className={h2}>Bounties: bonuses on top of view pay</h2>
        <p className={p}>
          Many campaigns add bounties — flat bonuses for specific achievements, like the
          first clip to hit 1M views, the best-performing clip of the week, or hitting a
          posting streak. Bounties are where a single standout clip can pay
          disproportionately well, and they&apos;re always listed on the campaign page
          before you join.
        </p>
        <h2 className={h2}>Team commissions</h2>
        <p className={p}>
          If you join a team, your captain earns a commission on the team&apos;s
          earnings — a small percentage that comes out of the platform&apos;s side, not
          out of your cut. Being on a good team doesn&apos;t reduce your pay, and teams
          often share what&apos;s working: which hooks are landing, which campaigns are
          paying reliably, which trends to ride.
        </p>
        <h2 className={h2}>A realistic timeline</h2>
        <p className={p}>
          Here&apos;s the part most guides skip: <strong className="text-ink">most beginners won&apos;t make thousands in
          month one.</strong> A realistic first month looks like learning the dashboard,
          posting your first 10–20 clips, and seeing a handful of them cross their view
          thresholds — maybe your first small payout, maybe not yet. Clippers who treat
          it like a skill — studying which of their clips hold attention past the first
          two seconds, doubling down on what works — tend to see earnings compound over
          months two and three as their clip library and instincts grow.
        </p>
        <p className={p}>
          The math that matters is views × rate. Ten clips averaging 50K views on a
          $50-per-100K campaign is $250. One clip hitting 2M views on the same campaign
          is $1,000. Volume gives you more shots on goal; quality raises the ceiling.
          Aim for both, but if you&apos;re starting out, volume first — you can&apos;t
          learn what works without reps.
        </p>
      </>
    ),
  },
  {
    slug: "best-editing-tools-for-clippers",
    title: "The Best Editing Tools for Clippers (Most Are Free)",
    category: "Tools",
    readTime: "5 min read",
    published: "2026-10-08",
    excerpt:
      "CapCut, DaVinci Resolve, InShot, and Premiere compared honestly — plus the three things that actually make clips earn, regardless of which app you use.",
    content: (
      <>
        <p className={p}>
          New clippers often assume they need expensive software. You don&apos;t. The
          clips that earn are the ones with strong hooks, clean pacing, and readable
          captions — all achievable with free tools. Here&apos;s an honest rundown of
          what to use and when.
        </p>
        <h2 className={h2}>CapCut — the default choice (free)</h2>
        <p className={p}>
          CapCut is what most clippers actually use, and for good reason: it&apos;s free,
          runs on phones and desktops, has auto-captions that are genuinely good, and
          ships with templates and trending effects that match what&apos;s already
          working on TikTok and Reels. If you&apos;re starting out, start here — it
          removes every excuse between an idea and a posted clip.
        </p>
        <h2 className={h2}>DaVinci Resolve — free and pro-grade</h2>
        <p className={p}>
          If you want desktop power without paying for it, DaVinci Resolve&apos;s free
          tier is astonishingly capable: proper color grading, keyframing, and clean
          exports. The learning curve is steeper than CapCut&apos;s, so it&apos;s best
          for clippers who enjoy the craft and want finer control over motion graphics
          and pacing. Overkill for talking-head clips; great for highly edited,
          effects-heavy content.
        </p>
        <h2 className={h2}>InShot — quick mobile edits (free with watermark options)</h2>
        <p className={p}>
          InShot is the lightweight option: trim, captions, music, and 9:16 canvas
          handling in about ninety seconds. It&apos;s ideal when you&apos;re turning
          around lots of simple clips and don&apos;t need templates or effects. The free
          tier works; just check your export settings so the watermark doesn&apos;t end
          up in a clip you submit.
        </p>
        <h2 className={h2}>Premiere Pro — the paid pro option</h2>
        <p className={p}>
          Adobe Premiere Pro is the industry standard for a reason, but it&apos;s a
          monthly subscription and overkill for most clipping. Consider it only if
          you&apos;re already fast in it or you&apos;re producing high-volume,
          template-driven content where its automation and presets save real time.
        </p>
        <h2 className={h2}>What actually matters (more than the app)</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">Captions, always.</strong> Most short-form
            video is watched on mute. Burned-in captions keep viewers watching — and
            watch time is what the algorithms reward.
          </li>
          <li>
            <strong className="text-ink">A hook in the first 2 seconds.</strong> The
            opening frame and first line decide whether someone swipes. State the payoff,
            ask the question, or show the surprising moment up front.
          </li>
          <li>
            <strong className="text-ink">Pacing: cut the dead air.</strong> Remove
            pauses, ums, and slow intros. A 20-second clip should feel like it
            couldn&apos;t be 18.
          </li>
          <li>
            <strong className="text-ink">Native 9:16.</strong> Film and export vertical
            at 1080×1920. Letterboxed or sideways clips look amateur and get
            skipped.
          </li>
        </ul>
        <p className={p}>
          Pick one editor, learn its keyboard shortcuts and caption workflow, and then
          stop shopping for tools. The clippers earning the most aren&apos;t winning on
          software — they&apos;re winning on reps, hooks, and reading what the data
          tells them about their own clips.
        </p>
      </>
    ),
  },
  {
    slug: "tiktok-clipper-guide",
    title: "The TikTok Clipper's Playbook",
    category: "Platform Guides",
    readTime: "6 min read",
    published: "2026-10-08",
    updated: "2026-12-10",
    excerpt:
      "Why TikTok is the highest-upside platform for clippers, how posting cadence and sounds work, and the one rule that protects your payout.",
    content: (
      <>
        <p className={p}>
          Of the four platforms Wondeed supports, TikTok has the highest upside for
          clippers starting from zero. Its recommendation system will show a brand-new
          account&apos;s video to thousands of strangers if the video performs — no
          follower base required. That discovery engine is exactly what pay-per-view
          clipping rewards.
        </p>
        <h2 className={h2}>Why TikTok first</h2>
        <p className={p}>
          On follower-based platforms, reach follows audience size. On TikTok, reach
          follows watch time and completion rate: if strangers watch your clip to the
          end, TikTok shows it to more strangers. A clipper with 1,200 followers can
          absolutely land a million-view clip. That&apos;s the whole game — and it&apos;s
          why TikTok campaigns are usually the most competitive and the most lucrative
          to crack.
        </p>
        <h2 className={h2}>Posting cadence: consistency beats bursts</h2>
        <p className={p}>
          Post one to three clips per day per account rather than dumping ten at once.
          Each post gets its own initial test audience, so spreading posts out gives
          every clip a fair shot and gives you daily feedback on what&apos;s landing.
          Skipping days is fine; vanishing for weeks and returning with a flood is not —
          the algorithm favors accounts with a steady rhythm.
        </p>
        <h2 className={h2}>Hooks: the first two seconds are the clip</h2>
        <p className={p}>
          TikTok decides a video&apos;s fate fast. Open with the payoff, the boldest
          claim, or the most visual moment — then deliver on it. &ldquo;This app paid me
          $200 for one video&rdquo; beats &ldquo;Hey guys, so today I wanted to talk
          about…&rdquo; every time. Write the hook before you film, and if the first
          version doesn&apos;t hold retention, re-cut the opening rather than
          re-filming the whole thing.
        </p>
        <h2 className={h2}>Sounds and trends: ride, don&apos;t copy</h2>
        <p className={p}>
          Trending sounds get a discovery boost, so check TikTok&apos;s trend
          discovery weekly and use sounds that fit your campaign&apos;s brief. But
          don&apos;t just copy a trending format wholesale — adapt it to the product.
          The clips that earn are the ones where the trend serves the message, not the
          ones where the message is duct-taped onto a trend. Always read the campaign
          brief first: some brands ban specific trends or require original audio.
        </p>
        <h2 className={h2}>Keep posts public until you are paid</h2>
        <p className={p}>
          This is the rule that protects your money: <strong className="text-ink">do not delete, privatize, or
          unlist a submitted clip until you&apos;ve been paid.</strong> Wondeed
          re-scans views periodically to verify earnings, and a clip it can&apos;t see
          is a clip it can&apos;t pay you for. Leave every submitted post public until
          the earnings are confirmed in your dashboard.
        </p>
        <h2 className={h2}>A starter checklist</h2>
        <ul className={ul}>
          <li>Verify your TikTok account (code in bio) before posting for campaigns.</li>
          <li>Read the campaign brief — allowed content, banned content, required hashtags or mentions.</li>
          <li>Film vertical, caption everything, hook in the first 2 seconds.</li>
          <li>Post 1–3x daily, submit each URL from your verified account.</li>
          <li>Leave posts public until you&apos;ve been paid for their views.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "get-paid-for-clipping-upi-paypal-crypto",
    title: "How to Get Paid for Clipping by UPI, PayPal or Crypto",
    category: "Earnings",
    readTime: "4 min read",
    published: "2026-12-12",
    excerpt:
      "The four payout methods Wondeed supports, the $10 minimum, how to request a payout, and the mistakes that delay your money.",
    content: (
      <>
        <p className={p}>
          <strong className="text-ink">Short answer:</strong> add a UPI ID, a PayPal email,
          or an Ethereum wallet for USDT or USDC, build a balance of at least $10, then
          press Request payout. Our team reviews the request and sends the money within
          24 hours. There is no monthly cycle: you choose when to get paid.
        </p>
        <h2 className={h2}>The four payout methods</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">UPI.</strong> Enter your UPI ID (it looks like
            name@bank). Best if you have an Indian bank account.
          </li>
          <li>
            <strong className="text-ink">PayPal.</strong> Enter the email address on your
            PayPal account. Works in most countries.
          </li>
          <li>
            <strong className="text-ink">USDT on Ethereum.</strong> Enter an Ethereum
            address (0x followed by 40 characters).
          </li>
          <li>
            <strong className="text-ink">USDC on Ethereum.</strong> Same address format as
            USDT.
          </li>
        </ul>
        <p className={p}>
          Those are the only four. Wondeed does not pay by bank transfer, Bitcoin, or
          stablecoins on other networks such as Tron or Solana.
        </p>
        <h2 className={h2}>How to add a payout method</h2>
        <p className={p}>
          On the website, open <strong className="text-ink">Dashboard → Payments</strong> and
          add your method. In our Discord server, use the{" "}
          <code>/payout-method add</code> command. You can save more than one; the first
          you add becomes your default, and you can change the default any time.
        </p>
        <p className={p}>
          Wondeed checks the format before saving: a UPI ID must contain @, a PayPal entry
          must be an email, and a crypto entry must be a valid Ethereum address. It cannot
          check that the account is yours, so copy it carefully.
        </p>
        <h2 className={h2}>How to request a payout</h2>
        <ol className="mt-4 list-decimal space-y-3 pl-6 text-ink-soft marker:font-bold marker:text-electric-deep">
          <li>Earn at least $10 from approved clips. Balances are kept in US dollars.</li>
          <li>Press <strong className="text-ink">Request payout</strong> on your dashboard. The request covers your whole available balance.</li>
          <li>Our team reviews the clips behind it and sends the money to your default method within 24 hours.</li>
          <li>You get a notification when the payout is marked as paid.</li>
        </ol>
        <h2 className={h2}>What delays or blocks a payout</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">A request is already waiting.</strong> You can have
            one open request at a time. New earnings wait for the next one.
          </li>
          <li>
            <strong className="text-ink">Less than $10 available.</strong> Anything under $10
            stays on your balance until you reach it.
          </li>
          <li>
            <strong className="text-ink">No payout method saved.</strong> Add one first.
          </li>
          <li>
            <strong className="text-ink">Deleted or private clips.</strong> Keep every
            submitted post public until you are paid. A clip we can&apos;t see is a clip we
            can&apos;t verify.
          </li>
          <li>
            <strong className="text-ink">Fake views.</strong> Our team reviews every payout
            request. Bought or botted views are removed, and a suspended account can&apos;t
            request payouts.
          </li>
        </ul>
        <h2 className={h2}>Crypto: check the network</h2>
        <p className={p}>
          USDT and USDC are sent on Ethereum. If your address belongs to an exchange, make
          sure that exchange accepts USDT or USDC deposits on the Ethereum network. Coins
          sent to an address that doesn&apos;t accept them may be lost.
        </p>
      </>
    ),
  },
  {
    slug: "wondeed-vs-content-rewards-vs-vyro",
    title: "Wondeed vs Content Rewards vs Vyro: Fees, Payouts and Minimums",
    category: "Getting Started",
    readTime: "6 min read",
    published: "2026-12-12",
    excerpt:
      "A side-by-side look at three clipping platforms: what each takes, when clippers get paid, the minimum brand budget, and where each one is stronger. Every competitor fact links to its source.",
    content: (
      <>
        <p className={p}>
          <strong className="text-ink">Short answer:</strong> Content Rewards takes a smaller
          cut from clippers (10% against Wondeed&apos;s 20%) and lets you withdraw from $1.
          Wondeed pays by UPI, PayPal or crypto within 24 hours of a request and has no
          minimum budget for brands. Vyro asks brands for at least $1,000 and doesn&apos;t
          publish its clipper fees or payout rules on its website.
        </p>
        <p className={p}>
          We checked every competitor fact on their own websites on 12 December 2026.
          Pricing and terms change, so follow the links before you decide. Where a site
          doesn&apos;t say something, we write &quot;not published&quot; rather than guess.
        </p>
        <h2 className={h2}>At a glance</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm text-ink-soft">
            <thead>
              <tr className="border-b border-line/10 text-ink">
                <th className="py-2 pr-4 font-semibold"></th>
                <th className="py-2 pr-4 font-semibold">Wondeed</th>
                <th className="py-2 pr-4 font-semibold">Content Rewards</th>
                <th className="py-2 font-semibold">Vyro</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4 font-semibold text-ink">Fee</td>
                <td className="py-2 pr-4">20% standard, agreed per campaign</td>
                <td className="py-2 pr-4">10% of clipper earnings; 0% on per-post and retainer campaigns of $5,000+</td>
                <td className="py-2">Not published</td>
              </tr>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4 font-semibold text-ink">Minimum withdrawal</td>
                <td className="py-2 pr-4">$10</td>
                <td className="py-2 pr-4">$1</td>
                <td className="py-2">Not published</td>
              </tr>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4 font-semibold text-ink">When you&apos;re paid</td>
                <td className="py-2 pr-4">On request, within 24 hours</td>
                <td className="py-2 pr-4">CPM: rounds of 7 days earning plus a 3-day hold</td>
                <td className="py-2">Not published</td>
              </tr>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4 font-semibold text-ink">Payout methods</td>
                <td className="py-2 pr-4">UPI, PayPal, USDT/USDC on Ethereum</td>
                <td className="py-2 pr-4">Whop wallet, then your bank</td>
                <td className="py-2">Not published</td>
              </tr>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4 font-semibold text-ink">Minimum brand budget</td>
                <td className="py-2 pr-4">None</td>
                <td className="py-2 pr-4">$1,000</td>
                <td className="py-2">$1,000</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 font-semibold text-ink">Platforms that pay</td>
                <td className="py-2 pr-4">TikTok, Instagram, YouTube (X clips can&apos;t earn yet)</td>
                <td className="py-2 pr-4">Set per campaign</td>
                <td className="py-2">All four, X included</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h2 className={h2}>Fees</h2>
        <p className={p}>
          <strong className="text-ink">Wondeed:</strong> the standard fee is 20% of campaign
          spend, agreed per campaign, and it comes out of the campaign rate. Clippers pay
          nothing to join or post.
        </p>
        <p className={p}>
          <strong className="text-ink">Content Rewards:</strong> its{" "}
          <a className="underline" href="https://b4e0vdqv6zgqeqj4pfgm.apps.whop.com/terms" rel="noopener noreferrer">
            creator terms
          </a>{" "}
          (updated 17 November 2026) charge clippers 10% on CPM and pool campaigns, 10% on
          per-post and retainer campaigns under $5,000, and 0% on those of $5,000 or more.
          Content Rewards Inc runs it and says it is independent of Whop, which processes
          its payouts. Older campaigns hosted on Whop itself follow{" "}
          <a className="underline" href="https://whop.com/content-rewards-terms-of-service/" rel="noopener noreferrer">
            Whop&apos;s own terms
          </a>
          , where Whop takes 10% from the brand.
        </p>
        <p className={p}>
          <strong className="text-ink">Vyro:</strong> its{" "}
          <a className="underline" href="https://vyro.com/" rel="noopener noreferrer">website</a>{" "}
          says brands set a rate per thousand verified views and a budget cap, and that
          flagged views are never billed. It doesn&apos;t publish a fee.
        </p>
        <h2 className={h2}>Getting paid</h2>
        <p className={p}>
          On Wondeed you request a payout whenever you have $10, and the team sends it
          within 24 hours to UPI, PayPal, or an Ethereum wallet for USDT or USDC. There is
          no fixed round to wait for. Our{" "}
          <a className="underline" href="/blog/get-paid-for-clipping-upi-paypal-crypto">payout guide</a>{" "}
          covers the details.
        </p>
        <p className={p}>
          Content Rewards pays CPM campaigns in rounds: seven days of earning, then a
          three-day hold, so a payout lands about every ten days. You can withdraw from
          your Whop wallet from $1; the transfer fee and speed depend on the method you
          pick. Vyro&apos;s website doesn&apos;t describe its payout minimum, method or
          timing.
        </p>
        <h2 className={h2}>How views are counted</h2>
        <p className={p}>
          Wondeed reads YouTube views from YouTube&apos;s official API and Instagram and
          TikTok views from the public post, and its team approves every clip before its
          views count. Content Rewards says it verifies views through the social
          platforms&apos; APIs and gives each clip a fraud-risk score from a third-party
          provider. Vyro says creators connect their accounts so it reads metrics from the
          platforms directly, and posts pass compliance and fraud checks before they count.
        </p>
        <h2 className={h2}>Which one fits you</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">Choose Content Rewards</strong> if a lower fee and a
            $1 withdrawal matter most.
          </li>
          <li>
            <strong className="text-ink">Choose Vyro</strong> if you&apos;re a brand with
            $1,000 or more that wants campaigns on all four networks, X included.
          </li>
          <li>
            <strong className="text-ink">Choose Wondeed</strong> if you want UPI payouts,
            payment within 24 hours of asking, or (as a brand) to start without a minimum
            budget.
          </li>
        </ul>
        <p className={p}>
          You don&apos;t have to pick only one: nothing in Wondeed&apos;s rules stops you
          joining campaigns elsewhere too.
        </p>
      </>
    ),
  },
  {
    slug: "is-wondeed-legit",
    title: "Is Wondeed Legit? How It Works and How You Get Paid",
    category: "Getting Started",
    readTime: "5 min read",
    published: "2026-12-12",
    excerpt:
      "What Wondeed checks before money moves, how payouts work, what's still limited, and how to check any clipping platform before you put time into it.",
    content: (
      <>
        <p className={p}>
          <strong className="text-ink">Short answer:</strong> Wondeed is a real clipping
          marketplace: brands fund campaigns, clippers post short videos about them, and
          clippers are paid per verified view. It&apos;s free to join, you can request a
          payout from $10, and the team sends it by UPI, PayPal or crypto within 24 hours.
          It is also a young platform with a small number of live campaigns, so read the
          limits below too.
        </p>
        <h2 className={h2}>Corrections to older reviews</h2>
        <p className={p}>
          Some review sites describe Wondeed using our own outdated pages. Here is what is
          true today:
        </p>
        <ul className={ul}>
          <li>
            <strong className="text-ink">No follower minimum.</strong> Wondeed itself doesn&apos;t
            require any following. An individual campaign can set its own requirement, and
            it shows on the campaign.
          </li>
          <li>
            <strong className="text-ink">Payouts are on request, not on a schedule.</strong>{" "}
            Once you have $10 you can ask for it, and it is sent within 24 hours.
          </li>
          <li>
            <strong className="text-ink">X clips can&apos;t earn yet.</strong> Wondeed pays for
            TikTok, Instagram and YouTube clips.
          </li>
        </ul>
        <h2 className={h2}>What Wondeed checks before money moves</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">Brand campaigns are reviewed.</strong> A new
            campaign starts as pending and only goes live after our team approves the brief.
          </li>
          <li>
            <strong className="text-ink">Funding is shown.</strong> A campaign card shows a
            Verified funds badge when its brand has deposited money with Wondeed.
          </li>
          <li>
            <strong className="text-ink">Clippers prove they own their accounts.</strong> You
            put a one-time code in your bio and a bot checks it. Clips from unverified
            accounts are rejected.
          </li>
          <li>
            <strong className="text-ink">Views come from the platform.</strong> YouTube views
            come from YouTube&apos;s official API, and Instagram and TikTok views are read from
            the public post. Nothing is self-reported.
          </li>
          <li>
            <strong className="text-ink">People review clips and payouts.</strong> Our team
            approves every clip before its views count and reviews every payout request.
            Bought or botted views are removed.
          </li>
        </ul>
        <h2 className={h2}>How you get paid</h2>
        <p className={p}>
          Save a payout method (a UPI ID, a PayPal email, or an Ethereum address for USDT or
          USDC), reach $10, and press Request payout. You get a notification when it&apos;s
          marked as paid. The{" "}
          <a className="underline" href="/blog/get-paid-for-clipping-upi-paypal-crypto">payout guide</a>{" "}
          has the full steps and what can delay a payout.
        </p>
        <h2 className={h2}>What&apos;s still limited</h2>
        <ul className={ul}>
          <li>Wondeed is new, and few campaigns run at once. Check the live list before you plan around it.</li>
          <li>Only YouTube has an official stats API. Instagram and TikTok numbers depend on reading the public post, so a private or deleted post can&apos;t be counted.</li>
          <li>The standard fee is 20%, higher than some other platforms. Our <a className="underline" href="/blog/wondeed-vs-content-rewards-vs-vyro">comparison</a> shows where others are cheaper.</li>
        </ul>
        <h2 className={h2}>How to check any clipping platform</h2>
        <ul className={ul}>
          <li>It should never charge you to join or to receive a payout you earned.</li>
          <li>It should say how views are counted and who checks them.</li>
          <li>It should publish its payout minimum, methods and timing before you sign up.</li>
          <li>It should have terms you can read and a way to raise a complaint.</li>
          <li>Start small: post a few clips and request your first payout before you invest hours.</li>
        </ul>
        <p className={p}>
          Wondeed&apos;s <a className="underline" href="/policies/clipper-terms">clipper terms</a>,{" "}
          <a className="underline" href="/policies/privacy-policy">privacy policy</a> and{" "}
          <a className="underline" href="/policies/grievance-officer">grievance page</a> are
          public. For anything else, write to support@wondeed.com or ask in our Discord.
        </p>
      </>
    ),
  },
  {
    slug: "what-a-clipping-campaign-costs",
    title: "What a Clipping Campaign Costs (and How Many Views You Get)",
    category: "Getting Started",
    readTime: "4 min read",
    published: "2026-12-12",
    excerpt:
      "For brands: how per-view pricing works on Wondeed, what the 20% fee covers, how far a budget goes at real campaign rates, and how the budget cap protects you.",
    content: (
      <>
        <p className={p}>
          <strong className="text-ink">Short answer:</strong> on Wondeed you choose a rate per
          100,000 views and a budget cap. You pay only for verified views, the cap includes
          Wondeed&apos;s fee, and there is no minimum budget, setup fee or subscription. A
          $1,000 budget at $40 per 100K views buys about 2.5 million views.
        </p>
        <h2 className={h2}>The three numbers you set</h2>
        <ul className={ul}>
          <li>
            <strong className="text-ink">Rate per 100K views.</strong> What you pay for every
            100,000 verified views. Clippers receive this rate minus the platform fee.
          </li>
          <li>
            <strong className="text-ink">Budget cap.</strong> What the campaign may spend,
            fee included. Spend is checked daily and after each payout request, and the
            campaign pauses at the first check after it reaches the cap.
          </li>
          <li>
            <strong className="text-ink">Minimum views per post (optional).</strong> Clips
            below it don&apos;t earn, which filters out low-effort posts.
          </li>
        </ul>
        <h2 className={h2}>Where the money goes</h2>
        <p className={p}>
          Wondeed&apos;s standard fee is 20% of campaign spend, agreed per campaign. It is
          part of your budget, not added on: with a $1,000 cap at the standard fee, up to
          $800 goes to clippers and $200 to Wondeed. You top up your balance before a
          campaign goes live, and anything you don&apos;t spend stays in your balance for
          your next campaign.
        </p>
        <h2 className={h2}>How far a budget goes</h2>
        <p className={p}>
          Views bought = budget ÷ rate × 100,000. Two campaigns on Wondeed have set rates of
          $3 and $40 per 100K; the middle row is an example. If you give bigger accounts a
          higher rate with follower tiers, those views cost more, so the budget buys fewer.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm text-ink-soft">
            <thead>
              <tr className="border-b border-line/10 text-ink">
                <th className="py-2 pr-4 font-semibold">Rate per 100K views</th>
                <th className="py-2 pr-4 font-semibold">Per 1,000 views</th>
                <th className="py-2 pr-4 font-semibold">Views for $1,000</th>
                <th className="py-2 font-semibold">To clippers (20% fee)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4">$3</td>
                <td className="py-2 pr-4">$0.03</td>
                <td className="py-2 pr-4">about 33.3 million</td>
                <td className="py-2">$2.40 per 100K</td>
              </tr>
              <tr className="border-b border-line/10">
                <td className="py-2 pr-4">$10 (example)</td>
                <td className="py-2 pr-4">$0.10</td>
                <td className="py-2 pr-4">10 million</td>
                <td className="py-2">$8 per 100K</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">$40</td>
                <td className="py-2 pr-4">$0.40</td>
                <td className="py-2 pr-4">2.5 million</td>
                <td className="py-2">$32 per 100K</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={p}>
          A lower rate stretches the budget further, but only if clippers choose your
          campaign; a higher rate costs more per view and pays clippers more for each clip.
        </p>
        <h2 className={h2}>What you only pay for</h2>
        <ul className={ul}>
          <li>Views on clips our team approved, from accounts the clipper verified.</li>
          <li>Views read from the platform: YouTube&apos;s official API, or the public Instagram or TikTok post.</li>
          <li>Not bought or botted views: our team reviews every clip and every payout request and removes fake engagement.</li>
        </ul>
        <h2 className={h2}>Compared with other platforms</h2>
        <p className={p}>
          Vyro and Content Rewards (for its CPM, per-post and retainer campaigns) ask brands
          for at least $1,000 per campaign; Wondeed
          has no minimum, so you can test with a small budget first. Our{" "}
          <a className="underline" href="/blog/wondeed-vs-content-rewards-vs-vyro">comparison</a>{" "}
          has the sources and the trade-offs.
        </p>
        <p className={p}>
          Ready to run one? <a className="underline" href="/brands">Start on the brands page</a>, or
          see <a className="underline" href="/pricing">pricing</a> for the full fee details.
        </p>
      </>
    ),
  },
];

export function getBlogPost(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((p) => p.slug === slug);
}
