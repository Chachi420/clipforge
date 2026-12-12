/**
 * Admin "Export to Excel": every registered clipper and client, plus
 * applications and callback leads, as one .xlsx workbook.
 *
 * Server-only (service-role database access). Called from the admin-only
 * route app/admin/export/route.ts, which checks the admin session first.
 *
 * Privacy: payout identifiers (UPI IDs, PayPal emails, wallet addresses)
 * are never selected from the database — the workbook only says whether a
 * payout method is set up and of which type(s).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sheet } from "write-excel-file/node";
import { AUTH_PROVIDER_LABELS } from "./types";

type Row = Record<string, any>;

export type ExportData = {
  profiles: Row[];
  socialAccounts: Row[];
  paymentMethods: Row[]; // user_id, type, is_default — never the identifier
  brands: Row[];
  brandRequests: Row[];
  callbacks: Row[];
  joins: Row[];
  clips: Row[];
  payouts: Row[];
  campaigns: Row[];
  topups: Row[];
};

/** Fetch every row of a table (PostgREST caps a page at 1,000). */
async function all(db: SupabaseClient, table: string, columns: string): Promise<Row[]> {
  const PAGE = 1000;
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select(columns).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function loadExportData(db: SupabaseClient): Promise<ExportData> {
  const [profiles, socialAccounts, paymentMethods, brands, brandRequests, callbacks, joins, clips, payouts, campaigns, topups] =
    await Promise.all([
      all(db, "profiles", "id, email, display_name, status, role, provider, public_profile, joined_at"),
      all(db, "social_accounts", "user_id, platform, handle, verified, follower_count, connected_at"),
      all(db, "payment_methods", "user_id, type, is_default"),
      all(db, "brands", "id, owner_id, name, contact_email, created_at"),
      all(db, "brand_requests", "company_name, contact_name, email, website, budget_range, status, message, created_at, reviewed_at"),
      all(db, "callback_requests", "name, phone, company, status, message, created_at"),
      all(db, "campaign_joins", "clipper_id"),
      all(db, "clips", "user_id, tracking_status"),
      all(db, "payouts", "user_id, status, estimated_amount, final_amount"),
      all(db, "campaigns", "brand_id, status"),
      all(db, "brand_topups", "brand_id, amount"),
    ]);
  return { profiles, socialAccounts, paymentMethods, brands, brandRequests, callbacks, joins, clips, payouts, campaigns, topups };
}

/* ---------------------------------------------------------------- */

const HEADER = { fontWeight: "bold" as const, backgroundColor: "#111318", textColor: "#FFFFFF" };
const PLATFORM: Record<string, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", x: "X", twitter: "X" };
const PAYOUT: Record<string, string> = { upi: "UPI", paypal: "PayPal", crypto: "Crypto", usdt: "USDT", usdc: "USDC", bank: "Bank" };

const d = (v: unknown) => (v ? new Date(String(v)) : null);
const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);
const label = (map: Record<string, string>, v: unknown) => map[String(v).toLowerCase()] ?? (v ? String(v) : "");
const yesNo = (v: unknown) => (v ? "Yes" : "No");

function groupBy<T extends Row>(rows: T[], key: string) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = String(r[key] ?? "");
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
}

function sheet(name: string, headers: string[], widths: number[], rows: unknown[][]): Sheet<any> {
  return {
    sheet: name,
    stickyRowsCount: 1,
    dateFormat: "dd mmm yyyy",
    columns: widths.map((width) => ({ width })),
    data: [
      headers.map((h) => ({ value: h, ...HEADER })),
      ...rows.map((r) => r.map((v) => (v === null || v === undefined ? null : (v as any)))),
    ],
  };
}

/** Build the workbook's sheets (pure — easy to test with sample data). */
export function buildExportSheets(data: ExportData): Sheet<any>[] {
  const byId = new Map(data.profiles.map((p) => [String(p.id), p]));
  const socialBy = groupBy(data.socialAccounts, "user_id");
  const payBy = groupBy(data.paymentMethods, "user_id");
  const joinsBy = groupBy(data.joins, "clipper_id");
  const clipsBy = groupBy(data.clips, "user_id");
  const payoutsBy = groupBy(data.payouts, "user_id");
  const campaignsBy = groupBy(data.campaigns, "brand_id");
  const topupsBy = groupBy(data.topups, "brand_id");
  const brandOwners = new Set(data.brands.map((b) => String(b.owner_id)));

  const clippers = data.profiles
    .filter((p) => (p.role ?? "clipper") === "clipper" && !brandOwners.has(String(p.id)))
    .sort((a, b) => String(b.joined_at).localeCompare(String(a.joined_at)));

  const clipperRows = clippers.map((p) => {
    const id = String(p.id);
    const accts = socialBy.get(id) ?? [];
    const pays = payBy.get(id) ?? [];
    const clips = clipsBy.get(id) ?? [];
    const payouts = payoutsBy.get(id) ?? [];
    const paid = payouts.filter((x) => x.status === "paid").reduce((s, x) => s + n(x.final_amount ?? x.estimated_amount), 0);
    const pending = payouts.filter((x) => x.status !== "paid").reduce((s, x) => s + n(x.final_amount ?? x.estimated_amount), 0);
    return [
      p.display_name ?? "",
      p.email ?? "",
      p.status ?? "",
      d(p.joined_at),
      label(AUTH_PROVIDER_LABELS, p.provider),
      yesNo(p.public_profile),
      accts.length,
      accts.filter((a) => a.verified).length,
      [...new Set(accts.map((a) => label(PLATFORM, a.platform)))].join(", "),
      accts.map((a) => a.handle).join(", "),
      accts.reduce((s, a) => s + n(a.follower_count), 0),
      yesNo(pays.length),
      [...new Set(pays.map((x) => label(PAYOUT, x.type)))].join(", "),
      (joinsBy.get(id) ?? []).length,
      clips.length,
      clips.filter((c) => c.tracking_status === "tracking").length,
      paid,
      pending,
    ];
  });

  const accountRows = data.socialAccounts
    .filter((a) => byId.has(String(a.user_id)))
    .map((a) => {
      const p = byId.get(String(a.user_id))!;
      return [p.display_name ?? "", p.email ?? "", label(PLATFORM, a.platform), a.handle ?? "", n(a.follower_count), yesNo(a.verified), d(a.connected_at)];
    });

  const clientRows = data.brands
    .slice()
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((b) => {
      const owner = byId.get(String(b.owner_id));
      const camps = campaignsBy.get(String(b.id)) ?? [];
      const tops = topupsBy.get(String(b.id)) ?? [];
      return [
        b.name ?? "",
        b.contact_email ?? "",
        owner?.display_name ?? "",
        owner?.email ?? "",
        owner?.status ?? "",
        d(b.created_at),
        camps.length,
        camps.filter((c) => c.status === "active").length,
        tops.reduce((s, t) => s + n(t.amount), 0),
        tops.length,
      ];
    });

  const requestRows = data.brandRequests
    .slice()
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((r) => [r.company_name ?? "", r.contact_name ?? "", r.email ?? "", r.website ?? "", r.budget_range ?? "", r.status ?? "", d(r.created_at), d(r.reviewed_at), r.message ?? ""]);

  const callbackRows = data.callbacks
    .slice()
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((c) => [c.name ?? "", c.phone ?? "", c.company ?? "", c.status ?? "", d(c.created_at), c.message ?? ""]);

  const summaryRows: unknown[][] = [
    ["Clippers registered", clipperRows.length],
    ["Clients (brand accounts)", clientRows.length],
    ["Brand applications", requestRows.length],
    ["Callback requests", callbackRows.length],
    ["Social accounts connected", accountRows.length],
    ["Exported at", new Date()],
    ["Note", "Payout identifiers (UPI IDs, PayPal emails, wallets) are intentionally not included."],
  ];

  return [
    sheet("Summary", ["Item", "Value"], [32, 70], summaryRows),
    sheet(
      "Clippers",
      ["Name", "Email", "Status", "Joined", "Signed in with", "Public profile", "Social accounts", "Verified accounts", "Platforms", "Handles", "Total followers", "Payout method set", "Payout method type", "Campaigns joined", "Clips submitted", "Clips tracking", "Paid out ($)", "Pending payout ($)"],
      [22, 30, 11, 13, 14, 13, 14, 15, 24, 34, 15, 16, 17, 15, 14, 13, 13, 17],
      clipperRows
    ),
    sheet("Social accounts", ["Clipper", "Email", "Platform", "Handle", "Followers", "Verified", "Connected"], [22, 30, 12, 26, 12, 10, 13], accountRows),
    sheet(
      "Clients",
      ["Brand", "Contact email", "Owner name", "Owner email", "Owner status", "Created", "Campaigns", "Active campaigns", "Total topped up ($)", "Top-ups"],
      [24, 30, 22, 30, 13, 13, 11, 15, 18, 9],
      clientRows
    ),
    sheet(
      "Brand applications",
      ["Company", "Contact name", "Email", "Website", "Budget range", "Status", "Submitted", "Reviewed", "Message"],
      [24, 22, 30, 28, 14, 11, 13, 13, 50],
      requestRows
    ),
    sheet("Callback requests", ["Name", "Phone", "Company", "Status", "Requested", "Message"], [22, 15, 24, 11, 13, 50], callbackRows),
  ];
}
