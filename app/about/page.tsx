
import type { Metadata } from "next";
import About from "@/components/home/About";

export const metadata: Metadata = {
  title: "About Us",
  description:
    "Learn about Pharmatide Labs and its approach to scientific information, documentation and transparency.",
};

export default function AboutPage() {
  return (
    <main>
      <h1 className="sr-only">
        About Pharmatide Labs
      </h1>

      <About />
    </main>
  );
}
