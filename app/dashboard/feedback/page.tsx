import { redirect } from "next/navigation";
import Header from "@/components/Header";
import FeedbackPanel from "@/components/FeedbackPanel";
import { getSessionUser } from "@/lib/auth";
import { isLive } from "@/lib/db";
import { getMyFeedback } from "@/lib/feedback-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feedback — Wondeed" };

export default async function FeedbackRoute() {
  if (isLive()) {
    const user = await getSessionUser().catch(() => null);
    if (!user) redirect("/login");
  }
  const items = await getMyFeedback().catch(() => []);
  return (
    <>
      <Header title="Feedback" subtitle="Tell us what to build, change or fix" />
      <div className="px-4 py-6 sm:px-8 sm:py-8">
        <FeedbackPanel initial={items} audience="clipper" />
      </div>
    </>
  );
}
