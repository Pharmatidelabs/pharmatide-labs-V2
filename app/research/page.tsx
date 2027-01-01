
import type { Metadata } from "next";
import ResearchCollections from "@/components/home/ResearchCollections";

export const metadata: Metadata = {
  title: "Research Areas",
  description:
    "Explore Pharmatide Labs scientific research classifications and information resources.",
};

export default function ResearchPage() {
  return (
    <main>
      <h1 className="sr-only">
        Scientific Research Areas
      </h1>

      <ResearchCollections />
    </main>
  );
}
