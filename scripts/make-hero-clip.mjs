#!/usr/bin/env node
/**
 * Turn any video into a hero background loop for the homepage clip wall.
 *
 *   node scripts/make-hero-clip.mjs <input.mp4> [--start 12.5] [--len 6] [--name kick-1] [--label "Kick"]
 *
 * Output (silent, 9:16, 360×640, ~24fps, H.264 with faststart — usually
 * 200–600 KB):
 *   public/clips/<name>.mp4   the loop
 *   public/clips/<name>.jpg   poster frame (shown before/instead of playback)
 * and adds/updates the entry in lib/hero-clips.json.
 *
 * Needs ffmpeg on PATH. Only use footage Wondeed has the rights or the
 * owner's permission to show.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
if (!input || !existsSync(input)) {
  console.error("Usage: node scripts/make-hero-clip.mjs <input video> [--start s] [--len s] [--name slug] [--label text]");
  process.exit(1);
}

const start = Number(opt("start", "0"));
const len = Math.min(10, Math.max(2, Number(opt("len", "6"))));
const name = String(opt("name", basename(input, extname(input))))
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
const label = opt("label", "");

const root = resolve(import.meta.dirname, "..");
const outDir = join(root, "public", "clips");
mkdirSync(outDir, { recursive: true });
const mp4 = join(outDir, `${name}.mp4`);
const jpg = join(outDir, `${name}.jpg`);

// Fill a 9:16 frame (centre crop), drop audio, small and seekable.
const vf = "scale=360:640:force_original_aspect_ratio=increase,crop=360:640,fps=24,format=yuv420p";
// -nostdin + ignored stdin: ffmpeg otherwise reads the terminal/pipe, which
// swallows the next line when this script runs in a `while read` loop.
const run = (a) =>
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...a], { stdio: ["ignore", "inherit", "inherit"] });

run(["-ss", String(start), "-t", String(len), "-i", input, "-vf", vf, "-an",
  "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-profile:v", "main",
  "-movflags", "+faststart", mp4]);
run(["-i", mp4, "-frames:v", "1", "-q:v", "5", jpg]);

const manifestPath = join(root, "lib", "hero-clips.json");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : [];
const entry = { id: name, src: `/clips/${name}.mp4`, poster: `/clips/${name}.jpg`, label };
const at = manifest.findIndex((c) => c.id === name);
if (at >= 0) manifest[at] = entry;
else manifest.push(entry);
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

const kb = (f) => Math.round(statSync(f).size / 1024);
console.log(`✓ ${name}: ${kb(mp4)} KB video, ${kb(jpg)} KB poster → lib/hero-clips.json (${manifest.length} clips)`);
