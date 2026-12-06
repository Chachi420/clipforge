import { redirect } from "next/navigation";
import Header from "@/components/Header";
import AgentAccessCard from "@/components/AgentAccessCard";
import { getSessionUser } from "@/lib/auth";
import { listApiKeys } from "@/lib/api-key-actions";

export const metadata = { title: "AI agents — Wondeed" };

export default async function AgentsRoute() {
  const user = await getSessionUser().catch(() => null);
  if (!user) redirect("/login");
  const apiKeys = await listApiKeys().catch(() => []);
  return (
    <>
      <Header title="AI agents" subtitle="Connect Claude, Cursor or ChatGPT to your Wondeed data" />
      <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        <AgentAccessCard initialKeys={apiKeys} />
      </div>
    </>
  );
}
