/**
 * Campaign resource links: labelled URLs a brand shares with its clippers
 * (Drive folder with the raw footage, brand kit, example edits…). Stored as
 * a jsonb array in campaigns.resource_links (migration 025).
 *
 * Plain module (no "use server"): used by the row mappers, the brand server
 * actions and the client UI alike.
 */
import type { ResourceLink } from "./types";

/** Same rule as lib/safe-url.ts isHttpUrl (kept local so this module has no
 *  runtime imports and runs under the plain Node test runner). */
function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export const MAX_RESOURCE_LINKS = 10;
export const MAX_LINK_LABEL = 60;

/** Tolerant read of the stored jsonb: drops anything malformed. */
export function parseResourceLinks(raw: unknown): ResourceLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ResourceLink[] = [];
  for (const item of raw) {
    const url = typeof item?.url === "string" ? item.url.trim() : "";
    if (!url || !isHttpUrl(url)) continue;
    const label = typeof item?.label === "string" ? item.label.trim().slice(0, MAX_LINK_LABEL) : "";
    out.push({ label: label || defaultLabel(url), url });
    if (out.length >= MAX_RESOURCE_LINKS) break;
  }
  return out;
}

/** Strict validation for writes: throws a message the brand can act on. */
export function cleanResourceLinks(input: unknown): ResourceLink[] {
  if (input == null) return [];
  if (!Array.isArray(input)) throw new Error("Resource links must be a list.");
  const rows = input
    .map((l: any) => ({
      label: typeof l?.label === "string" ? l.label.trim() : "",
      url: typeof l?.url === "string" ? l.url.trim() : "",
    }))
    .filter((l) => l.label || l.url);
  if (rows.length > MAX_RESOURCE_LINKS) throw new Error(`Add at most ${MAX_RESOURCE_LINKS} resource links.`);
  const seen = new Set<string>();
  return rows.map((l, i) => {
    if (!l.url) throw new Error(`Resource link ${i + 1} needs a URL.`);
    if (!isHttpUrl(l.url)) throw new Error(`Resource link ${i + 1} must be a full link starting with https://`);
    if (seen.has(l.url)) throw new Error(`Resource link ${i + 1} is listed twice.`);
    seen.add(l.url);
    return { label: (l.label || defaultLabel(l.url)).slice(0, MAX_LINK_LABEL), url: l.url };
  });
}

/** What kind of link this is, for the icon and a sensible default label. */
export function linkKind(url: string): "drive" | "dropbox" | "youtube" | "notion" | "figma" | "link" {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "link";
  }
  if (host.endsWith("drive.google.com") || host.endsWith("docs.google.com")) return "drive";
  if (host.endsWith("dropbox.com")) return "dropbox";
  if (host.endsWith("youtube.com") || host === "youtu.be") return "youtube";
  if (host.endsWith("notion.so") || host.endsWith("notion.site")) return "notion";
  if (host.endsWith("figma.com")) return "figma";
  return "link";
}

const KIND_LABEL: Record<ReturnType<typeof linkKind>, string> = {
  drive: "Google Drive",
  dropbox: "Dropbox",
  youtube: "YouTube",
  notion: "Notion",
  figma: "Figma",
  link: "Link",
};

export function defaultLabel(url: string): string {
  const kind = linkKind(url);
  if (kind !== "link") return KIND_LABEL[kind];
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}

export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Every link clippers should see: the legacy single "source material"
 *  link first (if it isn't already in the list), then the brand's links. */
export function allCampaignLinks(c: { sourceMaterialUrl?: string | null; resourceLinks?: ResourceLink[] }): ResourceLink[] {
  const links = [...(c.resourceLinks ?? [])];
  const src = c.sourceMaterialUrl?.trim();
  if (src && isHttpUrl(src) && !links.some((l) => l.url === src)) links.unshift({ label: "Source material", url: src });
  return links;
}
