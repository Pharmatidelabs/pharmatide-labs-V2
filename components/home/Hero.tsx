
import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";

export default function Hero() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate overflow-hidden bg-[#09070d] text-white"
    >
      {/* RESPONSIVE BACKGROUND ARTWORK */}

      <picture
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-30 block"
      >
        <source
          media="(min-width: 768px)"
          srcSet="/images/hero/pharmatide-hero-desktop.webp"
        />

        <img
          src="/images/hero/pharmatide-hero-mobile.webp"
          alt=""
          width={536}
          height={670}
          loading="eager"
          fetchPriority="high"
          className="object-center md:object-right"
          style={{
            display: "block",
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      </picture>

      {/* MOBILE CONTRAST OVERLAY */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 md:hidden"
        style={{
          background: `
            linear-gradient(
              180deg,
              rgba(9,7,13,0.96) 0%,
              rgba(9,7,13,0.82) 28%,
              rgba(9,7,13,0.65) 52%,
              rgba(9,7,13,0.30) 78%,
              rgba(9,7,13,0.45) 100%
            )
          `,
        }}
      />

      {/* DESKTOP CONTRAST OVERLAY */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 hidden md:block"
        style={{
          background: `
            linear-gradient(
              90deg,
              rgba(9,7,13,0.98) 0%,
              rgba(9,7,13,0.92) 25%,
              rgba(9,7,13,0.65) 48%,
              rgba(9,7,13,0.10) 78%,
              rgba(9,7,13,0.20) 100%
            )
          `,
        }}
      />

      {/* BRAND COLOR OVERLAY */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `
            radial-gradient(
              ellipse at 100% 100%,
              rgba(101,0,255,0.12),
              transparent 65%
            )
          `,
        }}
      />

      {/* HERO CONTENT */}

      <div className="relative mx-auto flex min-h-[450px] max-w-[1280px] items-center px-5 pb-12 pt-9 sm:min-h-[500px] sm:px-8 md:min-h-[520px] md:py-16 lg:min-h-[580px] lg:px-10">

        <div className="mx-auto w-full max-w-[620px] text-center md:mx-0 md:text-left">

          {/* BRAND EYEBROW */}

          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-purple-300/25 bg-[#2b1055]/50 px-4 py-2">

            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#c084fc]"
            />

            <span className="text-[10px] font-semibold tracking-[0.16em] text-[#e9d5ff] sm:text-xs">
              PHARMATIDE LABS
            </span>

          </div>

          {/* MAIN HEADLINE */}

          <h1
            id="hero-heading"
            className="text-[clamp(36px,8vw,72px)] font-bold leading-[1.08] tracking-tight"
          >

            <span className="block text-white">
              Where Science
            </span>

            <span className="block bg-gradient-to-r from-[#c084fc] via-[#b267f5] to-[#e9d5ff] bg-clip-text text-transparent">
              Meets Purity.
            </span>

          </h1>

          {/* ACCENT LINE */}

          <div
            aria-hidden="true"
            className="mx-auto my-5 h-[2px] w-16 bg-gradient-to-r from-[#6500ff] to-[#c084fc] md:mx-0 md:my-7"
          />

          {/* HERO DESCRIPTION */}

          <p className="mx-auto max-w-[490px] text-sm leading-7 text-[#e1d5ed] sm:text-base md:mx-0 md:leading-8">
            Explore our product information,
            research collections and supporting
            scientific documentation.
          </p>

          {/* HERO ACTIONS */}

          <div className="mx-auto mt-6 flex max-w-[460px] flex-col gap-3 sm:flex-row md:mx-0 md:mt-8">

            <Link
              href="/products"
              className="button-primary min-h-[52px] flex-1"
            >
              View Products

              <ArrowRight
                size={19}
                aria-hidden="true"
              />

            </Link>

            <Link
              href="/research"
              className="button-secondary min-h-[52px] flex-1"
              style={{
                backgroundColor: "rgba(9,7,13,0.55)",
              }}
            >

              <Layers
                size={18}
                aria-hidden="true"
              />

              Explore Collections

            </Link>

          </div>

        </div>

      </div>

      {/* BOTTOM ACCENT */}

      <div
        aria-hidden="true"
        className="h-[2px] bg-gradient-to-r from-transparent via-[#a855f7] to-transparent"
      />

    </section>
  );
}
