import { redirect } from "next/navigation";
import AgentAccessCard from "@/components/AgentAccessCard";
import { getSessionUser } from "@/lib/auth";
import { isAdminUser } from "@/lib/admin";
import { listApiKeys } from "@/lib/api-key-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI agents — Wondeed Admin" };

export default async function AdminAgentsPage() {
  // The admin layout already gates this; checked again because this page
  // mints platform-wide keys.
  if (!isAdminUser(await getSessionUser())) redirect("/dashboard");
  const keys = await listApiKeys("admin").catch(() => []);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">AI agents</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Give your own AI agent read access to the whole platform.
        </p>
      </div>
      <AgentAccessCard role="admin" initialKeys={keys} />
    </div>
  );
}
