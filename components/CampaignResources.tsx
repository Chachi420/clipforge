import { ExternalLink, FolderOpen, Link2, PlayCircle, FileText, PenTool, Box } from "lucide-react";
import type { Campaign, ResourceLink } from "@/lib/types";
import { allCampaignLinks, linkHost, linkKind } from "@/lib/resource-links";
import { safeHref } from "@/lib/safe-url";

const ICONS = {
  drive: FolderOpen,
  dropbox: Box,
  youtube: PlayCircle,
  notion: FileText,
  figma: PenTool,
  link: Link2,
} as const;

/** The links themselves, each opening in a new tab. */
export function ResourceList({ links }: { links: ResourceLink[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {links.map((l) => {
        const Icon = ICONS[linkKind(l.url)];
        const href = safeHref(l.url);
        if (!href) return null;
        return (
          <li key={l.url}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-3 rounded-lg border border-line/10 px-3 py-2.5 transition-colors hover:border-ink/30 hover:bg-ink/[0.03]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-ink/[0.06] text-ink">
                <Icon size={17} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{l.label}</span>
                <span className="block truncate text-xs text-ink-faint">{linkHost(l.url)}</span>
              </span>
              <ExternalLink size={15} className="shrink-0 text-ink-faint group-hover:text-ink" aria-hidden />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The brand's shared material for a campaign (Drive folder, brand kit…), on
 * the brand and admin pages.
 */
export default function CampaignResources({
  campaign,
  className = "",
}: {
  campaign: Campaign;
  className?: string;
}) {
  const links = allCampaignLinks(campaign);

  return (
    <section className={`rounded-card border border-line/10 bg-surface p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-ink">Resources</h3>
        {links.length > 0 && <span className="tnum text-xs text-ink-faint">{links.length}</span>}
      </div>
      {links.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">The brand hasn&apos;t shared any files or links for this campaign.</p>
      ) : (
        <ResourceList links={links} />
      )}
    </section>
  );
}
