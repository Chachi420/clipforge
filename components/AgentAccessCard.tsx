"use client";
import { useEffect, useState } from "react";
import { Badge, Button, Card, inputCls } from "@/components/ui";
import { createApiKey, revokeApiKey, type ApiKeyRow } from "@/lib/api-key-actions";
import type { KeyRole } from "@/lib/api-keys";
import { call } from "@/lib/action-result";

const COPY: Record<KeyRole, { server: string; body: string; placeholder: string }> = {
  clipper: {
    server: "wondeed",
    body: "Connect Claude, Cursor, ChatGPT or any MCP-capable agent to your Wondeed account. Your agent can read your campaigns, clips and live views, earnings, payouts and notifications whenever you ask. It cannot submit, change or delete anything.",
    placeholder: "Key name, e.g. Claude on my laptop",
  },
  brand: {
    server: "wondeed-brand",
    body: "Connect Claude, Cursor, ChatGPT or any MCP-capable agent to your brand. Your agent can read your balance and spend, your campaigns, the clips posted for them and how each clipper performs. It cannot create, change or approve anything.",
    placeholder: "Key name, e.g. Marketing team Claude",
  },
  admin: {
    server: "wondeed-admin",
    body: "Platform-wide read access for the Wondeed admin: users, brands, campaigns, clips and the review queue, payouts, brand requests and the activity log. Only this admin account can create these keys, and a key stops working if the account ever loses admin access. Read-only: approvals and payouts still happen in the panel. Keep these keys private.",
    placeholder: "Key name, e.g. Admin Claude",
  },
};

type Client = "claude-code" | "cursor" | "desktop" | "other";

const CLIENTS: { id: Client; label: string }[] = [
  { id: "claude-code", label: "Claude Code" },
  { id: "cursor", label: "Cursor / JSON" },
  { id: "desktop", label: "Claude Desktop" },
  { id: "other", label: "Other" },
];

function snippet(client: Client, url: string, key: string, server: string): string {
  switch (client) {
    case "claude-code":
      return `claude mcp add --transport http ${server} ${url} --header "Authorization: Bearer ${key}"`;
    case "cursor":
      return JSON.stringify(
        { mcpServers: { [server]: { url, headers: { Authorization: `Bearer ${key}` } } } },
        null, 2,
      );
    case "desktop":
      return JSON.stringify(
        {
          mcpServers: {
            [server]: {
              command: "npx",
              args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${key}`],
            },
          },
        },
        null, 2,
      );
    case "other":
      return `Server URL: ${url}\nTransport: Streamable HTTP\nHeader: Authorization: Bearer ${key}`;
  }
}

function when(iso: string | null) {
  if (!iso) return "never";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="outline"
      className="min-h-[36px] px-3 py-1.5 text-xs"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied" : "Copy"}
    </Button>
  );
}

export default function AgentAccessCard({ initialKeys, role = "clipper" }: { initialKeys: ApiKeyRow[]; role?: KeyRole }) {
  const copy = COPY[role];
  const [keys, setKeys] = useState(initialKeys);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [client, setClient] = useState<Client>("claude-code");
  const [url, setUrl] = useState("https://wondeed.com/api/mcp");

  useEffect(() => setUrl(`${window.location.origin}/api/mcp`), []);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const { key, row } = await call(createApiKey(name, role));
      setKeys((k) => [row, ...k]);
      setNewKey(key);
      setName("");
    } catch (e: any) {
      setError(e.message ?? "Could not create the key.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this key? Any agent using it will lose access immediately.")) return;
    setError(null);
    try {
      await call(revokeApiKey(id));
      setKeys((k) => k.filter((x) => x.id !== id));
    } catch (e: any) {
      setError(e.message ?? "Could not revoke the key.");
    }
  }

  const shownKey = newKey ?? "<your-api-key>";
  const code = snippet(client, url, shownKey, copy.server);

  return (
    <Card className="p-6">
      <div className="mb-1 flex items-center gap-2">
        <h3 className="font-bold text-ink">AI agents (MCP)</h3>
        <Badge>{role === "admin" ? "Admin · read-only" : "Read-only"}</Badge>
      </div>
      <p className="mb-5 max-w-2xl text-sm text-ink-soft">{copy.body}</p>

      {newKey && (
        <div className="mb-5 rounded-xl border border-status-success/30 bg-status-success/10 p-4">
          <div className="mb-2 text-sm font-semibold text-ink">Your new key. Copy it now: it won&apos;t be shown again.</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto whitespace-nowrap rounded-md bg-ink/[0.06] px-3 py-2 font-mono text-xs text-ink">{newKey}</code>
            <CopyButton text={newKey} />
          </div>
        </div>
      )}

      <div className="mb-5 flex flex-col gap-2 sm:flex-row">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={copy.placeholder}
          maxLength={60}
          className={`${inputCls} sm:max-w-xs`}
        />
        <Button onClick={create} disabled={busy}>{busy ? "Creating…" : "Create API key"}</Button>
      </div>

      {error && <p className="mb-4 rounded-md bg-status-error/10 px-3 py-2 text-sm text-status-error">{error}</p>}

      {keys.length > 0 && (
        <ul className="mb-6 divide-y divide-line/10 rounded-xl border border-line/10">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-ink">{k.name}</div>
                <div className="text-xs text-ink-faint">
                  <span className="font-mono">{k.prefix}…</span> · created {when(k.createdAt)} · last used {when(k.lastUsedAt)}
                </div>
              </div>
              <Button variant="ghost" className="min-h-[36px] px-3 py-1.5 text-xs text-status-error" onClick={() => revoke(k.id)}>
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="text-sm font-medium text-ink">Connect your agent</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {CLIENTS.map((c) => (
          <button
            key={c.id}
            onClick={() => setClient(c.id)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${client === c.id ? "bg-ink text-paper" : "bg-ink/[0.06] text-ink-soft hover:bg-ink/10"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-faint">
        {client === "claude-code" && "Run this in your terminal."}
        {client === "cursor" && "Add to ~/.cursor/mcp.json (or any client that takes a JSON server config with headers)."}
        {client === "desktop" && "Add to claude_desktop_config.json, then restart Claude Desktop. Needs Node.js."}
        {client === "other" && "Use these details in any client that supports remote MCP servers with a custom header."}
        {!newKey && " Create a key above and it will be filled in for you."}
      </p>
      <div className="mt-2 flex items-start gap-2">
        <pre className="flex-1 overflow-x-auto rounded-md bg-ink/[0.06] p-3 font-mono text-xs text-ink">{code}</pre>
        <CopyButton text={code} />
      </div>
    </Card>
  );
}
