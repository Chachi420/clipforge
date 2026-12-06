import AgentAccessCard from "@/components/AgentAccessCard";
import { requireBrand } from "@/lib/brand-actions";
import { listApiKeys } from "@/lib/api-key-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI agents — Wondeed for Brands" };

export default async function BrandAgentsPage() {
  await requireBrand();
  const keys = await listApiKeys("brand").catch(() => []);
  return (
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <div>
        <h1 className="display text-3xl">AI agents</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Connect Claude, Cursor or ChatGPT to your campaigns, clips and spend.
        </p>
      </div>
      <AgentAccessCard role="brand" initialKeys={keys} />
    </div>
  );
}
