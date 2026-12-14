import { redirect } from "next/navigation";
import Header from "@/components/Header";
import FeedbackPanel from "@/components/FeedbackPanel";
import { getSessionUser } from "@/lib/auth";
import { isLive } from "@/lib/db";
import { getMyFeedback } from "@/lib/feedback-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support — Wondeed" };

export default async function SupportRoute() {
  if (isLive()) {
    const user = await getSessionUser().catch(() => null);
    if (!user) redirect("/login");
  }
  const items = await getMyFeedback().catch(() => null);
  return (
    <>
      <Header title="Support" subtitle="Get help, report a problem or suggest an idea" />
      <div className="px-4 py-6 sm:px-8 sm:py-8">
        <FeedbackPanel initial={items} audience="clipper" />
      </div>
    </>
  );
}
