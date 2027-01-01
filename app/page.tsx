
import Hero from "@/components/home/Hero";
import FeaturedProducts from "@/components/home/FeaturedProducts";
import ResearchCollections from "@/components/home/ResearchCollections";
import About from "@/components/home/About";
import Documentation from "@/components/home/Documentation";
import FAQ from "@/components/home/FAQ";

export default function HomePage() {
  return (
    <main>
      <Hero />

      <FeaturedProducts />

      <ResearchCollections />

      <About />

      <Documentation />

      <FAQ />
    </main>
  );
}
