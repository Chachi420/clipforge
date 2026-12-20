import type { BlogPost } from "../blog-posts";
import { a, h2, ol, p, ul } from "./styles";

export const post: BlogPost = {
  slug: "youtube-shorts-clipping-guide",
  title: "YouTube Shorts Clipping: How to Get Paid per View",
  category: "Platform Guides",
  readTime: "6 min read",
  published: "2026-12-20",
  excerpt:
    "How to cut, post and submit YouTube Shorts for clipping campaigns, what counts as a verified view, and the mistakes that stop a Short from earning.",
  content: (
    <>
      <p className={p}>
        YouTube Shorts is one of the three platforms where clips earn on Wondeed, alongside Instagram Reels and
        TikTok. You cut a short vertical clip from a brand&apos;s or creator&apos;s video, post it on your own channel,
        submit the link, and earn the campaign&apos;s rate for every verified view. You don&apos;t need subscribers to
        start.
      </p>

      <h2 className={h2}>Step by step</h2>
      <ol className={ol}>
        <li>Sign in, open a live campaign that lists YouTube, and read its brief and rules.</li>
        <li>Get the source video from the brief, if the brand links one.</li>
        <li>Cut a vertical clip. Check the campaign&apos;s length rules and any required hashtags or tags.</li>
        <li>Post it as a Short from your own channel.</li>
        <li>Paste the Short&apos;s link on the campaign page within 24 hours of posting. Older posts are refused.</li>
        <li>Views are refreshed daily. Earnings build up in your balance, and you can request a payout from $10.</li>
      </ol>

      <h2 className={h2}>What makes a Short earn</h2>
      <ul className={ul}>
        <li><strong className="text-ink">The first two seconds.</strong> Open on the most surprising line or moment, not an intro.</li>
        <li><strong className="text-ink">One idea per clip.</strong> A single clear point holds viewers longer than a montage.</li>
        <li><strong className="text-ink">Readable captions.</strong> Many people watch without sound.</li>
        <li><strong className="text-ink">Volume.</strong> Posting more clips gives you more chances for one to take off.</li>
      </ul>

      <h2 className={h2}>Rules that stop a Short from earning</h2>
      <ul className={ul}>
        <li>Leaving out something the brief requires, such as a hashtag.</li>
        <li>Submitting the link more than 24 hours after posting.</li>
        <li>Not reaching the campaign&apos;s minimum views per post, when it sets one.</li>
      </ul>
      <p className={p}>
        Verifying your channel is optional, with one exception: a campaign that sets a follower minimum only takes clips
        from channels you&apos;ve verified.
      </p>

      <h2 className={h2}>How much can a Short make?</h2>
      <p className={p}>
        It depends on the campaign&apos;s rate and your views: views ÷ 100,000 × the rate per 100K views. Each campaign
        shows its rate once you sign in, before you join. Try different numbers in the{" "}
        <a className={a} href="/tools/clipping-earnings-calculator">clipping earnings calculator</a>.
      </p>

      <h2 className={h2}>Related guides</h2>
      <p className={p}>
        Posting on Reels too? Read the <a className={a} href="/blog/instagram-reels-clipping-guide">Instagram Reels clipping guide</a>.
        New to clipping? Start with <a className={a} href="/blog/how-to-become-a-clipper">how to become a clipper</a>.
      </p>
    </>
  ),
};
