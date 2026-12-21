/** Small builders for Discord messages, embeds and components. */
import { siteUrl } from "./config";
import { CLIP_STATUS } from "../clip-status";

export const EPHEMERAL = 64;
export const COLOR = { brand: 0x111111, ok: 0x22a559, warn: 0xe0a106, bad: 0xd93b3b, info: 0x5865f2 };

export const Style = { primary: 1, secondary: 2, success: 3, danger: 4, link: 5 } as const;

export function button(label: string, customId: string, style: number = Style.primary, disabled = false) {
  return { type: 2, label: label.slice(0, 80), custom_id: customId, style, disabled };
}

export function linkButton(label: string, url: string) {
  return { type: 2, label: label.slice(0, 80), url, style: Style.link };
}

export function row(...components: any[]) {
  return { type: 1, components: components.slice(0, 5) };
}

export function select(customId: string, placeholder: string, options: { label: string; value: string; description?: string }[]) {
  return row({
    type: 3,
    custom_id: customId,
    placeholder,
    options: options.slice(0, 25).map((o) => ({
      label: cut(o.label, 100),
      value: o.value,
      description: o.description ? cut(o.description, 100) : undefined,
    })),
  });
}

export function embed(e: {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: string;
  thumbnail?: string;
}) {
  return {
    title: e.title ? cut(e.title, 256) : undefined,
    description: e.description ? cut(e.description, 4000) : undefined,
    url: e.url,
    color: e.color ?? COLOR.brand,
    fields: (e.fields ?? []).slice(0, 25).map((f) => ({
      name: cut(f.name, 256),
      value: cut(f.value || "—", 1024),
      inline: f.inline,
    })),
    footer: e.footer ? { text: cut(e.footer, 2048) } : undefined,
    thumbnail: e.thumbnail ? { url: e.thumbnail } : undefined,
  };
}

export function cut(s: string, n: number): string {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

export function money(n: number): string {
  return `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function num(n: number): string {
  return Number(n || 0).toLocaleString("en-US");
}

/** Every link the bot posts is tagged, so Analytics can tell bot clicks from the Discord login return. */
export function site(path: string): string {
  const join = path.includes("?") ? "&" : "?";
  return `${siteUrl()}${path}${join}utm_source=discord&utm_medium=bot`;
}

/** The admin's two choices on one waiting payout. */
export function payRow(payoutId: string, prefix = "") {
  return row(
    button(`${prefix}Mark paid`, `adm:pay:paid:${payoutId}`, Style.success),
    button(`${prefix}Reject`, `adm:pay:reject:${payoutId}`, Style.danger)
  );
}

/** Simple ephemeral text reply payload. */
export function note(content: string, components: any[] = []) {
  return { content: cut(content, 2000), embeds: [], components, flags: EPHEMERAL };
}

export const STATUS_LABEL: Record<string, string> = {
  pending_review: `⏳ ${CLIP_STATUS.pending_review.label}`,
  tracking: `✅ ${CLIP_STATUS.tracking.label}`,
  not_tracking: `✖️ ${CLIP_STATUS.not_tracking.label}`,
  flagged: `🚩 ${CLIP_STATUS.flagged.label}`,
};
