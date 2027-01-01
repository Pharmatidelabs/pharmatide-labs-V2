
import Image from "next/image";
import Link from "next/link";

const navigation = [
  { label: "Home", href: "/" },
  { label: "About Us", href: "/about" },
  { label: "Research Areas", href: "/research" },
];

const resources = [
  {
    label: "Documentation Center",
    href: "/documentation",
  },
  {
    label: "Frequently Asked Questions",
    href: "/faq",
  },
];

export default function Footer() {
  return (
    <footer
      className="relative isolate overflow-hidden border-t border-[#39264e]"
      style={{
        background: `
          linear-gradient(
            135deg,
            #09070d 0%,
            #210d40 55%,
            #09070d 100%
          )
        `,
      }}
    >
      {/* BACKGROUND GLOW */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(ellipse at 0% 100%, rgba(101,0,255,0.10), transparent 60%)",
        }}
      />

      <div className="site-container py-8 md:py-12">

        {/* MAIN FOOTER GRID */}

        <div className="grid grid-cols-2 gap-x-5 gap-y-7 lg:grid-cols-[1.3fr_0.8fr_1fr_1fr] lg:gap-10">

          {/* BRAND INFORMATION */}

          <div className="col-span-2 lg:col-span-1">

            <Link
              href="/"
              aria-label="Pharmatide Labs homepage"
              className="inline-flex rounded-lg bg-white p-2.5"
            >
              <Image
                src="/images/branding/pharmatide-logo.png"
                alt="Pharmatide Labs"
                width={330}
                height={78}
                className="h-auto w-[180px] md:w-[210px]"
              />
            </Link>

            <p className="mt-4 text-sm font-semibold text-white md:text-base">
              Where Science Meets Purity.
            </p>

            <p className="mt-2 max-w-[320px] text-[13px] leading-6 text-[#b9afc9]">
              Scientific information, quality
              documentation and transparency.
            </p>

          </div>

          {/* MAIN NAVIGATION */}

          <nav aria-labelledby="footer-navigation-heading">

            <h2
              id="footer-navigation-heading"
              className="mb-2 text-sm font-semibold text-white md:text-base"
            >
              Navigation
            </h2>

            <ul>
              {navigation.map((item) => (
                <li key={item.href}>

                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center py-2 text-[13px] leading-snug text-[#b9afc9] transition-colors hover:text-[#e9d5ff] md:text-sm"
                  >
                    {item.label}
                  </Link>

                </li>
              ))}
            </ul>

          </nav>

          {/* RESOURCES */}

          <nav aria-labelledby="footer-resources-heading">

            <h2
              id="footer-resources-heading"
              className="mb-2 text-sm font-semibold text-white md:text-base"
            >
              Resources
            </h2>

            <ul>
              {resources.map((item) => (
                <li key={item.href}>

                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center py-2 text-[13px] leading-snug text-[#b9afc9] transition-colors hover:text-[#e9d5ff] md:text-sm"
                  >
                    {item.label}
                  </Link>

                </li>
              ))}
            </ul>

          </nav>

          {/* WEBSITE INFORMATION */}

          <div className="col-span-2 border-t border-white/10 pt-5 lg:col-span-1 lg:border-0 lg:pt-0">

            <h2 className="mb-3 text-sm font-semibold text-white md:text-base">
              Website Information
            </h2>

            <p className="max-w-[420px] text-[13px] leading-6 text-[#b9afc9]">
              Our website and supporting documentation
              are currently under development.
            </p>

          </div>

        </div>

        {/* COPYRIGHT */}

        <div className="mt-7 border-t border-white/10 pt-5 md:mt-10">

          <div className="flex flex-col items-center justify-between gap-2 text-center md:flex-row md:text-left">

            <p className="text-[11px] leading-relaxed text-[#b9afc9] md:text-xs">
              &copy; {new Date().getFullYear()}{" "}
              Pharmatide Labs. All rights reserved.
            </p>

            <p className="text-[11px] leading-relaxed text-[#b9afc9] md:text-xs">
              Official Pharmatide Labs Website
            </p>

          </div>

        </div>

      </div>
    </footer>
  );
}
