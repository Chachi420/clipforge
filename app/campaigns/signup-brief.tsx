import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { DiscordCta } from "@/components/DiscordCta";
import { Reveal } from "@/components/motion";
import { MIN_PAYOUT_USD } from "@/lib/payout-math";

// Step 1 is already done (they're browsing campaigns): starting with
// progress shown makes finishing more likely than starting from zero.
const STEPS = [
  { title: "Pick a campaign", body: "You're already here. Open any card for the rate and the rules.", done: true },
  {
    title: "Sign up with Discord",
    body: "Continue with Discord creates your free clipper account and adds you to our server, where briefs drop and the team answers questions.",
    done: false,
  },
  {
    title: "Post and get paid",
    body: `Link the accounts you post from, add UPI, PayPal or crypto, and earn on every verified view. Cash out from $${MIN_PAYOUT_USD}.`,
    done: false,
  },
];

/**
 * Sign-up brief under the live campaigns. One primary action: Discord sign-up
 * both creates the clipper account and joins the server, so visitors aren't
 * asked to choose between the two. Discord alone stays as the quiet option.
 */
export function SignupBrief() {
  return (
    <section aria-labelledby="campaigns-start" className="rounded-card border border-line/10 bg-surface p-6 sm:p-10">
      <Reveal as="p" className="micro-label">
        How to start
      </Reveal>
      <Reveal as="h2" delay={60} id="campaigns-start" className="display mt-3 max-w-2xl text-[clamp(1.75rem,4vw,2.75rem)]">
        You&apos;re two steps from your first payout.
      </Reveal>

      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Reveal key={s.title} as="li" delay={100 + i * 60} className="flex gap-4">
            <span
              aria-hidden
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                s.done ? "bg-emerald-400/15 text-emerald-500" : "border border-line/15 text-ink"
              }`}
            >
              {s.done ? <Check size={16} /> : i + 1}
            </span>
            <div>
              <h3 className="font-bold text-ink">
                {s.title}
                {s.done && <span className="sr-only"> (done)</span>}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{s.body}</p>
            </div>
          </Reveal>
        ))}
      </ol>

      <Reveal delay={300} className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link href="/login" className="group glass-btn-primary min-h-[52px] px-8 py-4 text-base">
          Create my clipper account{" "}
          <ArrowRight size={18} aria-hidden className="transition-transform duration-micro group-hover:translate-x-0.5" />
        </Link>
        <DiscordCta className="glass-btn min-h-[52px] px-7 py-4 text-base" label="Just join the Discord" />
      </Reveal>
      <p className="mt-4 text-sm text-ink-faint">
        Free, no following needed.{" "}
        <Link href="/clip" className="font-semibold text-ink-soft underline-offset-2 hover:underline">
          How clipping works
        </Link>{" "}
        ·{" "}
        <Link href="/faq" className="font-semibold text-ink-soft underline-offset-2 hover:underline">
          FAQ
        </Link>
      </p>
    </section>
  );
}
