import { NextResponse } from "next/server";
import writeXlsxFile from "write-excel-file/node";
import { getSessionUser } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { buildExportSheets, loadExportData } from "@/lib/admin-export";
import { logAdminActionInternal } from "@/lib/admin-internal";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /admin/export — Excel workbook of every registered clipper and client.
 * Route handlers don't pass through app/admin/layout.tsx, so the admin
 * check happens here, before any data is read. Non-admins get a plain 404
 * (no hint that the endpoint exists). Every export is written to the audit log.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!isAdminUser(user)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const db = createServiceClient();
  if (!db) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  let buffer: Buffer;
  let counts: Record<string, number>;
  try {
    const data = await loadExportData(db);
    const sheets = buildExportSheets(data);
    counts = Object.fromEntries(sheets.map((s) => [s.sheet ?? "", Math.max(0, s.data.length - 1)]));
    buffer = await writeXlsxFile(sheets).toBuffer();
  } catch (e) {
    console.error("[admin export] failed:", (e as Error).message);
    return NextResponse.json({ error: "Export failed. Try again." }, { status: 500 });
  }

  try {
    await logAdminActionInternal({
      actor: user?.email ?? "admin",
      action: "export_users",
      targetType: "export",
      targetId: "users-xlsx",
      summary: "Exported clippers and clients to Excel",
      metadata: counts,
    });
  } catch {
    /* audit failure must not block the download */
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="wondeed-clippers-and-clients-${stamp}.xlsx"`,
      "Cache-Control": "no-store, private",
    },
  });
}
