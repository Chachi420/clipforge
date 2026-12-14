"use client";
import { useRef, useState } from "react";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { inputCls } from "@/components/ui";
import { safeHref } from "@/lib/safe-url";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/**
 * Campaign thumbnail (cover image): upload an image file, or paste a link.
 * Uploads go to the public "campaign-covers" bucket (migration 028) under the
 * brand's own user folder; the field's value is always the final https URL.
 */
export default function CoverUrlField({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const preview = safeHref(value);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(!!value && !value.includes("/storage/v1/object/public/campaign-covers/"));

  async function handleFile(file: File) {
    setError(null);
    const ext = TYPES[file.type];
    if (!ext) return setError("Use a JPG, PNG, WebP or GIF image.");
    if (file.size > MAX_BYTES) return setError("That image is over 5 MB. Please use a smaller one.");
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return setError("Uploads need Supabase. Paste an image link instead.");
    setUploading(true);
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again to upload.");
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upError } = await supabase.storage
        .from("campaign-covers")
        .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
      if (upError) {
        throw new Error(
          /bucket not found/i.test(upError.message)
            ? "Thumbnail uploads aren't switched on yet. Paste an image link instead for now."
            : upError.message
        );
      }
      const { data } = supabase.storage.from("campaign-covers").getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (e: any) {
      setError(e.message ?? "Upload failed.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    // Not <Field>: that is a <label>, and a click anywhere in it would
    // trigger the first button (the file picker).
    <div>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">
        Campaign thumbnail (optional)
      </span>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="group relative flex aspect-[16/10] w-full max-w-[220px] shrink-0 items-center justify-center overflow-hidden rounded-card border border-dashed border-line/25 bg-ink/[0.03] text-ink-soft transition-colors hover:border-ink/40 hover:text-ink disabled:cursor-wait"
          aria-label={preview ? "Replace thumbnail" : "Upload thumbnail"}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Thumbnail preview" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1.5 text-xs font-medium">
              <ImagePlus size={22} aria-hidden />
              Upload image
            </span>
          )}
          {uploading && (
            <span className="absolute inset-0 flex items-center justify-center bg-paper/70">
              <Loader2 size={20} className="animate-spin" aria-hidden />
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs text-ink-faint">
            Shown on your campaign card. Wide images (16:10) look best. JPG, PNG or WebP up to 5 MB. Leave empty to use your logo.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-full border border-line/20 px-3 py-1.5 text-xs font-medium text-ink hover:border-ink/40"
            >
              <ImagePlus size={13} aria-hidden /> {preview ? "Replace" : "Upload"}
            </button>
            <button
              type="button"
              onClick={() => setShowLink((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line/20 px-3 py-1.5 text-xs font-medium text-ink hover:border-ink/40"
            >
              <Link2 size={13} aria-hidden /> Paste link
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-soft hover:text-status-error"
              >
                <X size={13} aria-hidden /> Remove
              </button>
            )}
          </div>
          {showLink && (
            <input
              type="url"
              inputMode="url"
              className={inputCls}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="https://… image link"
              aria-label="Thumbnail image link"
            />
          )}
          {error && <p className="text-xs text-status-error">{error}</p>}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />
    </div>
  );
}
