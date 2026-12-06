// Wondeed MCP server — Streamable HTTP transport, stateless, JSON responses.
//
//   POST /api/mcp   Authorization: Bearer wnd_…   body: JSON-RPC 2.0
//
// Keys are made on the "AI agents" pages: /dashboard/agents (clippers),
// /brand/agents (brands), /admin/agents (the admin account only). A key's
// role picks its tool set; every tool is read-only and scoped to the key's
// owner (lib/mcp/tools.ts, brand-tools.ts, admin-tools.ts).
import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, type ApiKeyPrincipal, type KeyRole } from "@/lib/api-keys";
import { createServiceClient } from "@/lib/supabase/service";
import { CLIPPER_TOOLS, ToolInputError, type ToolDef } from "@/lib/mcp/tools";
import { BRAND_TOOLS } from "@/lib/mcp/brand-tools";
import { ADMIN_TOOLS } from "@/lib/mcp/admin-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const TOOLSETS: Record<KeyRole, ToolDef[]> = { clipper: CLIPPER_TOOLS, brand: BRAND_TOOLS, admin: ADMIN_TOOLS };
const BY_NAME: Record<KeyRole, Map<string, ToolDef>> = {
  clipper: new Map(CLIPPER_TOOLS.map((t) => [t.name, t])),
  brand: new Map(BRAND_TOOLS.map((t) => [t.name, t])),
  admin: new Map(ADMIN_TOOLS.map((t) => [t.name, t])),
};
const SERVER_INFO: Record<KeyRole, { name: string; title: string; version: string }> = {
  clipper: { name: "wondeed", title: "Wondeed", version: "1.1.0" },
  brand: { name: "wondeed-brand", title: "Wondeed for Brands", version: "1.1.0" },
  admin: { name: "wondeed-admin", title: "Wondeed Admin", version: "1.1.0" },
};
const ABOUT = "Wondeed is a clipping marketplace: brands pay clippers per 100k views on short-form clips. ";
const INSTRUCTIONS: Record<KeyRole, string> = {
  clipper: ABOUT +
    "These tools read the signed-in clipper's own data: profile, campaigns, clips with live view counts, earnings, payouts, social accounts and notifications. " +
    "Start with get_my_profile or get_earnings_summary for an overview.",
  brand: ABOUT +
    "These tools read the signed-in brand's own data: balance and spend, campaigns, the clips posted for them and per-clipper performance. " +
    "Start with get_brand_overview.",
  admin: ABOUT +
    "These read-only tools cover the whole platform for the Wondeed admin: users, brands, campaigns, clips and the review queue, payouts, brand requests and the admin activity log. " +
    "Start with admin_get_overview. Nothing here can change data.",
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};

type RpcId = string | number | null;
interface RpcRequest { jsonrpc: "2.0"; id?: RpcId; method: string; params?: any }

const ok = (id: RpcId, result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: RpcId, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...extra } });
}

function unauthorized(message: string) {
  return json(err(null, -32001, message), 401, {
    "WWW-Authenticate": `Bearer realm="wondeed", error="invalid_token", error_description="${message}"`,
  });
}

async function handle(msg: RpcRequest, principal: ApiKeyPrincipal): Promise<object | null> {
  const { role } = principal;
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case "initialize": {
      const requested = msg.params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0];
      return ok(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO[role],
        instructions: INSTRUCTIONS[role],
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: TOOLSETS[role].map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const tool = BY_NAME[role].get(msg.params?.name);
      if (!tool) return err(id, -32602, `Unknown tool: ${msg.params?.name}`);
      const db = createServiceClient();
      if (!db) return err(id, -32603, "Server is not configured.");
      const args = msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
      try {
        const result = await tool.run(args, { userId: principal.userId, brandId: principal.brandId, db });
        return ok(id, {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        });
      } catch (e: any) {
        // Tool failures go back to the model as isError results, not protocol errors.
        const message = e instanceof ToolInputError ? e.message : e?.message ?? "Tool failed.";
        if (!(e instanceof ToolInputError)) console.error(`[mcp] ${tool.name} failed:`, e);
        return ok(id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    // Nothing to list, but answer politely so clients don't error.
    case "resources/list":
      return ok(id, { resources: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      if (isNotification) return null; // notifications/initialized, cancelled, …
      return err(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return unauthorized("Missing API key. Create one at wondeed.com/dashboard/agents and send it as 'Authorization: Bearer <key>'.");
  const principal = await authenticateApiKey(token);
  if (!principal) return unauthorized("Invalid or revoked API key.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(err(null, -32700, "Parse error"), 400);
  }

  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as RpcRequest[];
  if (messages.length === 0 || messages.length > 20) return json(err(null, -32600, "Invalid request"), 400);

  const replies: object[] = [];
  for (const m of messages) {
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") {
      // A JSON-RPC response or garbage from the client: nothing to answer.
      if (m && typeof m === "object" && ("result" in m || "error" in m)) continue;
      replies.push(err((m as any)?.id ?? null, -32600, "Invalid request"));
      continue;
    }
    const r = await handle(m, principal);
    if (r) replies.push(r);
  }

  if (replies.length === 0) return new NextResponse(null, { status: 202, headers: CORS });
  return json(batch ? replies : replies[0]);
}

// Stateless server: no server-initiated SSE stream, no sessions to delete.
export async function GET() {
  return new NextResponse("Method Not Allowed", { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export async function DELETE() {
  return new NextResponse("Method Not Allowed", { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
