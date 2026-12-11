import type { Metadata } from "next";
import { JsonLd, organizationSchema, websiteSchema } from "@/components/JsonLd";
import ClipLanding from "./clip/page";

// `/` shows the clipper landing page; edits to app/clip/page.tsx land on both.
// Own title/canonical and site-level JSON-LD stay here.
export const metadata: Metadata = {
  title: "Wondeed — Get Paid for Every View Your Clips Earn",
  description:
    "Wondeed is a pay-per-view clipping marketplace. Brands post campaigns with a per-view rate; clippers post clips and earn per verified view.",
  alternates: { canonical: "/" },
};

// Segment config isn't inherited from the imported page; keep in step with app/clip/page.tsx.
export const revalidate = 300;

export default function Landing() {
  return (
    <>
      <JsonLd data={organizationSchema()} />
      <JsonLd data={websiteSchema()} />
      <ClipLanding />
    </>
  );
}
