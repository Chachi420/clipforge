"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Upload } from "lucide-react";
import { Dialog } from "@/components/ui";

type Target = { slug: string; name: string };

const uploadHref = (c: Target) => `/dashboard/campaigns/${c.slug}?upload=1`;

/**
 * Upload from the dashboard home. The upload itself runs on the campaign page,
 * whose server function is allowed the minutes a post lookup can take. With
 * several campaigns it asks which, so a clip never lands in the wrong one.
 */
export default function UploadClipsButton({ campaigns, primary }: { campaigns: Target[]; primary: boolean }) {
  const [choosing, setChoosing] = useState(false);
  const cls = `${primary ? "glass-btn-primary" : "glass-btn"} inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap px-5 py-2.5 text-sm font-semibold`;
  const label = (
    <>
      <Upload size={16} aria-hidden /> Upload clips
    </>
  );

  if (campaigns.length < 2) {
    return (
      <Link href={campaigns[0] ? uploadHref(campaigns[0]) : "/dashboard/campaigns"} prefetch={false} className={cls}>
        {label}
      </Link>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setChoosing(true)} aria-haspopup="dialog" className={cls}>
        {label}
      </button>
      {choosing && (
        <Dialog title="Upload clips" subtitle="Which campaign are these clips for?" onClose={() => setChoosing(false)}>
          <ul className="divide-y divide-line/10 rounded-card border border-line/10">
            {campaigns.map((c, i) => (
              <li key={c.slug}>
                <Link
                  href={uploadHref(c)}
                  prefetch={false}
                  autoFocus={i === 0}
                  className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-ink/[0.04]"
                >
                  {c.name}
                  <ChevronRight size={16} aria-hidden className="shrink-0 text-ink-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  );
}
