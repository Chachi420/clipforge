"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ResourceLink } from "@/lib/types";
import { MAX_LINK_LABEL, MAX_RESOURCE_LINKS, defaultLabel } from "@/lib/resource-links";
import { isHttpUrl } from "@/lib/safe-url";

const input =
  "w-full rounded-lg border border-line/15 bg-paper px-3 py-2.5 text-base text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-ink/40 sm:text-sm";

/** Brand-side list editor for a campaign's resource links. */
export default function ResourceLinksEditor({
  value,
  onChange,
}: {
  value: ResourceLink[];
  onChange: (next: ResourceLink[]) => void;
}) {
  const set = (i: number, patch: Partial<ResourceLink>) =>
    onChange(value.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => onChange(value.filter((_, k) => k !== i));
  const add = () => onChange([...value, { label: "", url: "" }]);
  const full = value.length >= MAX_RESOURCE_LINKS;

  return (
    <div className="space-y-2">
      {value.map((l, i) => {
        const badUrl = l.url.trim() !== "" && !isHttpUrl(l.url.trim());
        return (
          <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <input
              aria-label={`Link ${i + 1} label`}
              value={l.label}
              maxLength={MAX_LINK_LABEL}
              onChange={(e) => set(i, { label: e.target.value })}
              placeholder={l.url && isHttpUrl(l.url) ? defaultLabel(l.url) : "Label, e.g. Brand kit"}
              className={`${input} sm:w-56 sm:shrink-0`}
            />
            <div className="min-w-0 flex-1">
              <input
                aria-label={`Link ${i + 1} URL`}
                type="url"
                value={l.url}
                onChange={(e) => set(i, { url: e.target.value })}
                placeholder="https://drive.google.com/…"
                className={`${input} ${badUrl ? "!border-status-error/60" : ""}`}
              />
              {badUrl && <p className="mt-1 text-xs text-status-error">Use a full link starting with https://</p>}
            </div>
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={`Remove link ${i + 1}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-lg text-ink-faint transition-colors hover:bg-status-error/10 hover:text-status-error sm:self-auto"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={add}
        disabled={full}
        className="inline-flex items-center gap-1.5 rounded-full border border-line/20 px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={15} aria-hidden /> {full ? `Up to ${MAX_RESOURCE_LINKS} links` : "Add link"}
      </button>
    </div>
  );
}
