
import type { Metadata } from "next";
import Documentation from "@/components/home/Documentation";

export const metadata: Metadata = {
  title: "Documentation Center",
  description:
    "Pharmatide Labs scientific information, analytical documentation and supporting quality records.",
};

export default function DocumentationPage() {
  return (
    <main>
      <h1 className="sr-only">
        Pharmatide Labs Documentation Center
      </h1>

      <Documentation />
    </main>
  );
}
