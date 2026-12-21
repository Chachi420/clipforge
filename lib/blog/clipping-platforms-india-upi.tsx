import type { BlogPost } from "../blog-posts";
import { a, h2, p, ul } from "./styles";

/**
 * Every figure was read on the platform's own site on 20 Dec 2026 (linked in
 * the name column). Re-check all of them before editing, and move CHECKED_ON.
 */
const CHECKED_ON = "20 December 2026";

const ROWS = [
  { name: "Wondeed", href: "/pricing", payout: "UPI, PayPal, USDT or USDC", min: "$10", cut: "None", where: "Reels, Shorts, TikTok" },
  { name: "Musubiclip", href: "https://musubiclip.com", payout: "UPI", min: "₹10", cut: "5% of each withdrawal", where: "Reels, Shorts" },
  { name: "INDclipping", href: "https://indclipping.com/pricing", payout: "UPI or bank", min: "₹500", cut: "None", where: "Reels, Shorts, Facebook Reels" },
  { name: "ClipConnect", href: "https://clipconnect.in", payout: "UPI", min: "₹500", cut: "10% of earnings", where: "Reels, Shorts" },
  { name: "Game of Creators", href: "https://gameofcreators.com/solutions/clipping-platform-india", payout: "UPI, bank, Skydo or crypto", min: "$5", cut: "Amount not published", where: "YouTube, Instagram, TikTok, Twitter" },
  { name: "Dashrize", href: "https://dashrize.com/terms", payout: "Site says UPI or bank; terms say bank only", min: "₹2,000", cut: "15% of earnings", where: "YouTube, Instagram, Facebook, Twitter" },
];

const cell = "py-2 pr-4 align-top";

export const post: BlogPost = {
  slug: "clipping-platforms-india-upi",
  title: "Clipping Platforms in India That Pay by UPI (2026)",
  category: "Earnings",
  readTime: "5 min read",
  published: "2026-12-20",
  excerpt:
    "Six clipping platforms for India compared: payout methods, minimum withdrawal, what each takes from clippers, and where you can post. Checked Dec 2026.",
  content: (
    <>
      <p className={p}>
        <strong className="text-ink">Short answer:</strong> Wondeed, Musubiclip, INDclipping, ClipConnect and Game of
        Creators all say they pay clippers by UPI. Musubiclip has the lowest minimum withdrawal at ₹10. Wondeed and
        INDclipping take nothing from what clippers earn.
      </p>
      <p className={p}>
        Wondeed is our platform, so read this with that in mind. We took every other figure from that company&apos;s own
        website on {CHECKED_ON}. We have not tested their payouts. Terms change, so open the links before you decide.
      </p>

      <h2 className={h2}>Side by side</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm text-ink-soft">
          <thead>
            <tr className="border-b border-line/10 text-ink">
              <th className="py-2 pr-4 font-semibold">Platform</th>
              <th className="py-2 pr-4 font-semibold">Pays by</th>
              <th className="py-2 pr-4 font-semibold">Minimum withdrawal</th>
              <th className="py-2 pr-4 font-semibold">Taken from clippers</th>
              <th className="py-2 font-semibold">Where you post</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.name} className="border-b border-line/10">
                <td className={`${cell} font-semibold text-ink`}>
                  <a className={a} href={r.href} rel="noopener noreferrer">{r.name}</a>
                </td>
                <td className={cell}>{r.payout}</td>
                <td className={cell}>{r.min}</td>
                <td className={cell}>{r.cut}</td>
                <td className={cell}>{r.where}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className={h2}>Details the table hides</h2>
      <ul className={ul}>
        <li><strong className="text-ink">INDclipping</strong> moves earnings to your wallet once your approved views on a campaign reach 5,000.</li>
        <li><strong className="text-ink">Game of Creators</strong> says any processing charge is shown before you confirm a withdrawal.</li>
        <li><strong className="text-ink">Dashrize</strong> processes withdrawals weekly and asks for identity verification first.</li>
        <li><strong className="text-ink">Wondeed</strong> keeps balances in US dollars and sends payouts within 24 hours after review.</li>
        <li><strong className="text-ink">TikTok</strong> isn&apos;t available in India, so Reels and Shorts are what matter here.</li>
      </ul>

      <h2 className={h2}>What about Content Rewards and Vyro?</h2>
      <p className={p}>
        Content Rewards{" "}
        <a className={a} href="https://contentrewards.com/articles/clipping-campaigns-india" rel="noopener noreferrer">accepts clippers from India</a>{" "}
        and pays through Whop, which shows the methods open in your country. Its India article mentions a bank account or
        a wallet, not UPI. Vyro&apos;s website doesn&apos;t say whether it serves India. Our{" "}
        <a className={a} href="/blog/wondeed-vs-content-rewards-vs-vyro">comparison of Wondeed, Content Rewards and Vyro</a>{" "}
        covers the rest.
      </p>

      <h2 className={h2}>How to choose</h2>
      <ul className={ul}>
        <li><strong className="text-ink">Compare the rate first.</strong> A platform that takes nothing can still pay less if its campaigns pay less per view.</li>
        <li><strong className="text-ink">Use the same unit.</strong> Some sites quote pay per 1,000 views. Wondeed quotes it per 100,000.</li>
        <li><strong className="text-ink">Check the minimum.</strong> A lower minimum lets you test a real payout sooner.</li>
        <li><strong className="text-ink">Look at live campaigns.</strong> You need one that suits your account today.</li>
      </ul>
      <p className={p}>
        On Wondeed you see each campaign&apos;s rate after you sign in, before you join. You can see{" "}
        <a className={a} href="/clipping-jobs-india">what&apos;s live for clippers in India</a> without an account. Not sure
        a platform is safe? Use these <a className={a} href="/blog/is-clipping-real-or-fake">seven checks</a>.
      </p>
    </>
  ),
};
