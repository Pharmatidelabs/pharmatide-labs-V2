
import type { Metadata } from "next";
import FAQ from "@/components/home/FAQ";

export const metadata: Metadata = {
  title: "Frequently Asked Questions",
  description:
    "Frequently asked questions about Pharmatide Labs, scientific information and supporting documentation.",
};

export default function FAQPage() {
  return (
    <main>
      <h1 className="sr-only">
        Pharmatide Labs Frequently Asked Questions
      </h1>

      <FAQ />
    </main>
  );
}
