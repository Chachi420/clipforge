import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Brand sign in — Wondeed",
  description: "Sign in to your Wondeed brand account to manage campaigns and budgets.",
  robots: { index: false, follow: false },
};

export default function BrandLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
