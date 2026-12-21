import type { BlogPost } from "../blog-posts";
import { a, h2, ol, p, ul } from "./styles";

export const post: BlogPost = {
  slug: "is-clipping-real-or-fake",
  title: "Is Clipping Real or Fake? How to Check Before You Start",
  category: "Getting Started",
  readTime: "4 min read",
  published: "2026-12-20",
  excerpt:
    "Clipping is real work that brands pay for, but some offers are scams. Seven checks to run on any platform, and why real clips can still earn nothing.",
  content: (
    <>
      <p className={p}>
        <strong className="text-ink">Short answer:</strong> clipping is real. Brands and creators pay people to cut
        short videos and post them, usually at a set rate per view. What can be fake is a particular platform or offer.
        The clearest warning sign is being asked to pay before you can earn.
      </p>

      <h2 className={h2}>Why a brand would pay you for clips</h2>
      <p className={p}>
        A brand that buys an ad pays for attention. A clipping campaign buys the same thing from many small accounts:
        you post the clip, people watch it, and the brand pays for the views. That is why a clipper with a new account
        can still earn. The brand is paying for views, not for your follower count.
      </p>

      <h2 className={h2}>Seven checks before you join</h2>
      <ol className={ol}>
        <li><strong className="text-ink">Joining is free.</strong> Walk away from any joining fee, deposit or paid training.</li>
        <li><strong className="text-ink">The payout rules are public.</strong> You should find the minimum, the methods and the timing.</li>
        <li><strong className="text-ink">You see the rate before you post.</strong> Nobody should tell you the rate after the work is done.</li>
        <li><strong className="text-ink">It says how views are counted.</strong> And who decides when a view doesn&apos;t count.</li>
        <li><strong className="text-ink">It never asks for a password, OTP or UPI PIN.</strong> Receiving money by UPI never needs your PIN.</li>
        <li><strong className="text-ink">The web address is right.</strong> Check the spelling, because look-alike sites copy real names.</li>
        <li><strong className="text-ink">A small test works.</strong> Post a few clips and get one payout before you give it more time.</li>
      </ol>

      <h2 className={h2}>Why a real platform can still pay you nothing</h2>
      <p className={p}>Earning $0 doesn&apos;t always mean a scam. On Wondeed, these are the usual reasons:</p>
      <ul className={ul}>
        <li>The clip stayed under the campaign&apos;s minimum views per post.</li>
        <li>The link was submitted more than 24 hours after posting.</li>
        <li>The clip didn&apos;t follow the brief, so our team didn&apos;t approve it.</li>
        <li>The views were bought or botted, so they were removed.</li>
      </ul>
      <p className={p}>
        No honest platform can promise you an income either. Most clips get few views, and what you earn depends on the
        ones that take off.
      </p>

      <h2 className={h2}>How Wondeed answers these checks</h2>
      <p className={p}>
        Joining is free and Wondeed takes no cut from clippers. You can request a payout from $10, by UPI, PayPal or
        crypto, and it is sent within 24 hours after review. Campaign rates are shown after you sign in, before you
        join. Our only website is wondeed.com. Wondeed is also young and runs few campaigns at a time, which we explain
        in <a className={a} href="/blog/is-wondeed-legit">Is Wondeed legit?</a>
      </p>
      <p className={p}>
        Want to compare first? See{" "}
        <a className={a} href="/blog/clipping-platforms-india-upi">clipping platforms in India that pay by UPI</a>.
      </p>
    </>
  ),
};
