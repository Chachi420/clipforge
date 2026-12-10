/** Shown to the admin when approving a clip whose post another clip holds. */
export const POST_TAKEN_MESSAGE =
  "This post is already counted on another clip, so this one can't be approved. Reject it instead.";

/** True for the one-clip-per-post index (migration 031) refusing a write. */
export function isPostTaken(error: { code?: string; message?: string } | null): boolean {
  return error?.code === "23505" && !!error.message?.includes("clips_one_per_post");
}
