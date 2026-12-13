"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import { Badge, Button, Card, inputCls } from "@/components/ui";
import { deleteAccountAction, signOutAction, updateProfile } from "@/lib/actions";
import { AUTH_PROVIDER_LABELS, type ClipperProfile } from "@/lib/types";
import DiscordConnectCard from "@/components/DiscordConnectCard";
import { call } from "@/lib/action-result";

function Heatmap({ data }: { data: number[] }) {
  // data[0] = 363 days ago … data[363] = today. Render 52 week columns.
  const weeks = Array.from({ length: 52 }, (_, w) => data.slice(w * 7, w * 7 + 7));
  const shade = (v: number) => (v === 0 ? 0 : v <= 2 ? 1 : v <= 5 ? 2 : v <= 10 ? 3 : 4);
  const shades = ["bg-ink/5", "bg-electric/25", "bg-electric/50", "bg-electric/70", "bg-electric"];
  return (
    <div>
      <div className="flex gap-[3px]">
        {weeks.map((days, w) => (
          <div key={w} className="flex flex-col gap-[3px]">
            {days.map((v, d) => (
              <span key={d} title={`${v} clip${v === 1 ? "" : "s"}`} className={`h-2.5 w-2.5 rounded-[3px] ${shades[shade(v)]}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1.5 text-xs sm:text-[11px] text-ink-faint">
        Less {shades.map((s, i) => <span key={i} className={`h-2.5 w-2.5 rounded-[3px] ${s}`} />)} More
      </div>
    </div>
  );
}

export default function SettingsView({
  profile,
  activity,
  discordError = null,
}: {
  profile: ClipperProfile;
  activity: number[];
  /** Why the last Link Discord failed (from /auth/callback). */
  discordError?: string | null;
}) {
  const [publicProfile, setPublicProfile] = useState(profile.publicProfile);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();

  async function save(next?: { publicProfile?: boolean }) {
    setSaving(true);
    setError(null);
    try {
      await call(updateProfile({
        displayName,
        bio,
        publicProfile: next?.publicProfile ?? publicProfile,
      }));
      setEditing(false);
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublic() {
    const next = !publicProfile;
    setPublicProfile(next);
    await save({ publicProfile: next });
  }

  return (
    <>
      <Header title="Settings" subtitle="Manage your profile and preferences" />
      <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <Card className="p-6">
          <div className="flex items-center gap-4">
            {profile.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ink/10 text-2xl font-bold text-ink">
                {displayName.slice(0, 1)}
              </span>
            )}
            <div>
              <div className="text-lg font-bold text-ink">{displayName}</div>
              <div className="flex items-center gap-2 text-sm text-ink-faint">
                <Badge tone="success">{profile.status}</Badge>
                <span>Joined {new Date(profile.joinedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                <span>·</span>
                <span>{AUTH_PROVIDER_LABELS[profile.provider]} login</span>
              </div>
            </div>
          </div>
        </Card>

        <div id="discord">
          <DiscordConnectCard
            linked={Boolean(profile.discordId)}
            inGuild={Boolean(profile.discordInGuild)}
            username={profile.discordUsername ?? null}
            linkError={discordError}
          />
        </div>

        <Card className="p-6">
          <h3 className="mb-4 font-bold text-ink">Profile</h3>
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="text-sm font-medium text-ink">Display name</div>
                {editing ? (
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={`${inputCls} mt-1 max-w-xs`}
                  />
                ) : (
                  <div className="text-sm text-ink-soft">{displayName}</div>
                )}
              </div>
            </div>
            <div>
              <div className="text-sm font-medium text-ink">About</div>
              {editing ? (
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  placeholder="Tell others about yourself…"
                  className={`${inputCls} mt-1`}
                />
              ) : (
                <div className="text-sm text-ink-faint">
                  {profile.bio || "No bio yet. Add one to tell others about yourself."}
                </div>
              )}
            </div>
            {error && <p className="rounded-md bg-status-error/10 px-3 py-2 text-sm text-status-error">{error}</p>}
            <div className="flex justify-end gap-2">
              {editing && (
                <Button variant="ghost" onClick={() => { setEditing(false); setDisplayName(profile.displayName); setBio(profile.bio ?? ""); }}>
                  Cancel
                </Button>
              )}
              <Button variant="outline" onClick={() => (editing ? save() : setEditing(true))} disabled={saving}>
                {saving ? "Saving…" : editing ? "Save" : "Edit"}
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="mb-4 font-bold text-ink">Public profile</h3>
          <div className="flex items-center justify-between">
            <p className="max-w-md text-sm text-ink-soft">
              {publicProfile
                ? "Your profile is public. Anyone with the link can see it."
                : "Only you can see your profile. Turn on to share a public link."}
            </p>
            <button
              role="switch"
              aria-checked={publicProfile}
              onClick={togglePublic}
              className={`relative h-7 w-12 shrink-0 rounded-full transition ${publicProfile ? "bg-ink" : "bg-ink/15"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${publicProfile ? "left-6" : "left-1"}`} />
            </button>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="mb-4 font-bold text-ink">Account info</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-faint">Email</dt><dd className="text-ink-soft">{profile.email}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-faint">Auth provider</dt><dd className="text-ink-soft">{AUTH_PROVIDER_LABELS[profile.provider]}</dd></div>
          </dl>
        </Card>

        <Card className="p-6">
          <h3 className="mb-1 font-bold text-ink">Clip activity</h3>
          <p className="mb-4 text-sm text-ink-faint">Last 12 months</p>
          <div className="mb-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div><div className="tnum text-xl font-bold text-ink">{profile.clipsSubmitted.toLocaleString("en-US")}</div><div className="text-ink-faint">Clips submitted</div></div>
            <div><div className="tnum text-xl font-bold text-ink">{profile.avgClipsPerDay}</div><div className="text-ink-faint">Avg clips / day</div></div>
            <div><div className="tnum text-xl font-bold text-ink">{profile.activeDays}</div><div className="text-ink-faint">Active days</div></div>
          </div>
          <div className="overflow-x-auto pb-1">
            <Heatmap data={activity} />
          </div>
        </Card>

        <div className="flex justify-end">
          <form action={signOutAction}>
            <Button variant="outline" type="submit">Sign out</Button>
          </form>
        </div>

        {/* Danger zone */}
        <Card className="border-status-error/30 p-6">
          <h3 className="mb-1 font-bold text-status-error">Danger zone</h3>
          <p className="mb-4 text-sm text-ink-soft">
            Permanently delete your account and all associated data — profile,
            connected accounts, clips, and earnings history. This cannot be undone.
          </p>
          {!confirmDelete ? (
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(true)}
              className="border-status-error/40 text-status-error hover:bg-status-error/10"
            >
              Delete account
            </Button>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-medium text-ink">
                Type <span className="font-bold">DELETE</span> to confirm:
              </p>
              <input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className={`${inputCls} max-w-xs`}
                autoComplete="off"
              />
              <div className="flex gap-2">
                <form
                  action={async () => {
                    setDeleting(true);
                    try {
                      await call(deleteAccountAction());
                    } catch (e: any) {
                      // redirect() throws NEXT_REDIRECT on success — don't show as error
                      if (!e?.message?.includes("NEXT_REDIRECT")) {
                        setError(e.message ?? "Could not delete account.");
                        setDeleting(false);
                      }
                    }
                  }}
                >
                  <Button
                    type="submit"
                    disabled={deleteConfirmText !== "DELETE" || deleting}
                    className="bg-status-error text-white hover:bg-status-error/90 disabled:opacity-40"
                  >
                    {deleting ? "Deleting…" : "Yes, delete my account"}
                  </Button>
                </form>
                <Button
                  variant="ghost"
                  onClick={() => { setConfirmDelete(false); setDeleteConfirmText(""); }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
