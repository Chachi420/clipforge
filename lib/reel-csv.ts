/**
 * Randomiser campaigns (#175): parse a brand's reel CSV. Pure, tested
 * (tests/reel-csv.test.ts). Columns: drive_link (required), title (optional);
 * the header row is optional. Only https Google Drive / Docs links pass.
 */

/** Upload size limit (characters, ~1 MB), checked by uploadReels. */
export const MAX_REEL_CSV_CHARS = 1_000_000;

export const MAX_REEL_ROWS = 2000;
const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);

export type ReelRow = { driveUrl: string; title: string | null };
export type ParsedReels = { rows: ReelRow[]; duplicates: number; errors: string[] };

/** One CSV line into cells; handles "quoted, cells" and "" escapes. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

export function isDriveLink(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && DRIVE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function parseReelCsv(text: string): ParsedReels {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let linkCol = 0;
  let titleCol = 1;
  let start = 0;
  const first = cells(lines[0] ?? "").map((c) => c.toLowerCase());
  if (first.includes("drive_link")) {
    linkCol = first.indexOf("drive_link");
    titleCol = first.indexOf("title");
    start = 1;
  }

  const rows: ReelRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  let read = 0;
  for (let i = start; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    if (++read > MAX_REEL_ROWS) {
      errors.push(`Only the first ${MAX_REEL_ROWS} rows were read. Upload the rest in another file.`);
      break;
    }
    const row = cells(lines[i]);
    const link = row[linkCol] ?? "";
    const label = `Row ${i + 1}`;
    if (!link) { errors.push(`${label}: no drive_link`); continue; }
    if (!isDriveLink(link)) { errors.push(`${label}: not a Google Drive link`); continue; }
    if (seen.has(link)) { duplicates++; continue; }
    seen.add(link);
    const title = titleCol >= 0 ? row[titleCol] || null : null;
    rows.push({ driveUrl: link, title });
  }
  return { rows, duplicates, errors };
}
