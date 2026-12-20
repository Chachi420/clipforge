import type { BlogPost } from "../blog-posts";
import { a, h2, ol, p, ul } from "./styles";

export const post: BlogPost = {
  slug: "instagram-reels-clipping-guide",
  title: "Instagram Reels Clipping: How to Get Paid per View",
  category: "Platform Guides",
  readTime: "5 min read",
  published: "2026-12-20",
  excerpt:
    "How to post Reels for clipping campaigns, why your account must be public, which link to submit, and the mistakes that stop a Reel from earning.",
  content: (
    <>
      <p className={p}>
        On Wondeed, a Reel earns the campaign&apos;s rate for every verified view. You join a campaign, post a Reel made
        from the brand&apos;s content on your own Instagram account, and submit its link within 24 hours. Wondeed has no
        follower minimum, though a single campaign can set its own.
      </p>

      <h2 className={h2}>Step by step</h2>
      <ol className={ol}>
        <li>Sign in, open a live campaign that lists Instagram, and read its brief.</li>
        <li>Set your Instagram account to public.</li>
        <li>Cut a vertical 9:16 clip that follows the brief&apos;s length and format rules.</li>
        <li>Post it as a Reel with every hashtag and tag the brief asks for.</li>
        <li>Open the Reel, copy its own link, and paste it on the campaign page within 24 hours.</li>
        <li>Our team reviews it. Once it is approved, its views count and are refreshed daily.</li>
      </ol>

      <h2 className={h2}>Why your account must be public</h2>
      <p className={p}>
        Wondeed reads Instagram views from the public post. If the account is private, or you delete or archive the Reel,
        the views can&apos;t be read. Keep the Reel up and public until you&apos;ve been paid for it.
      </p>

      <h2 className={h2}>What stops a Reel from earning</h2>
      <ul className={ul}>
        <li>Submitting your profile link instead of the Reel&apos;s own link.</li>
        <li>Submitting a Reel that is more than 24 hours old.</li>
        <li>Leaving out something the brief requires, such as a hashtag.</li>
        <li>Staying under the campaign&apos;s minimum views per post, when it sets one.</li>
        <li>Bought or botted views, which our team removes.</li>
      </ul>

      <h2 className={h2}>Making a Reel people finish</h2>
      <ul className={ul}>
        <li>Start on the strongest line or moment. Skip the intro.</li>
        <li>Add captions, and keep them clear of the buttons and text Instagram puts over the video.</li>
        <li>Stick to one idea, and cut every pause that doesn&apos;t help it.</li>
        <li>Post several different clips. One of them taking off matters more than any single edit.</li>
      </ul>

      <h2 className={h2}>Getting paid</h2>
      <p className={p}>
        Earnings build up in your balance in US dollars. From $10 you can{" "}
        <a className={a} href="/blog/get-paid-for-clipping-upi-paypal-crypto">request a payout by UPI, PayPal or crypto</a>.
        Posting on YouTube as well? Read the{" "}
        <a className={a} href="/blog/youtube-shorts-clipping-guide">YouTube Shorts guide</a>.
      </p>
    </>
  ),
};
