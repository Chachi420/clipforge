"use client";
import { Field, inputCls } from "@/components/ui";
import { safeHref } from "@/lib/safe-url";

/** Cover image link for a campaign, with a 16:10 preview once it's a valid link. */
export default function CoverUrlField({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const preview = safeHref(value);
  return (
    <Field label="Cover image link (optional)">
      <input
        type="url"
        inputMode="url"
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://…"
      />
      <span className="mt-1.5 block text-xs text-ink-faint">
        Shown on your campaign card. Wide images work best. Leave empty to use your logo.
      </span>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Cover preview"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="mt-3 aspect-[16/10] w-full max-w-xs rounded-card border border-line/10 object-cover"
        />
      )}
    </Field>
  );
}
