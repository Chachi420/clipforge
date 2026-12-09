import { DiscordLogo } from "@/components/DiscordLogo";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";

type DiscordCtaProps = {
  /** Button styling; defaults to the secondary glass button used next to primary CTAs. */
  className?: string;
  label?: string;
  iconSize?: number;
};

/** "Join our Discord" link to the Wondeed server, opened in a new tab. */
export function DiscordCta({
  className = "glass-btn min-h-[52px] px-7 py-4 text-base",
  label = "Join our Discord",
  iconSize = 18,
}: DiscordCtaProps) {
  return (
    <a
      href={DISCORD_INVITE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <DiscordLogo size={iconSize} />
      {label}
    </a>
  );
}
