
import {
  Microscope,
  ClipboardList,
  BookOpen,
  Dna,
} from "lucide-react";

const principles = [
  {
    title: "Scientific Information",
    description:
      "A structured approach to presenting scientific and technical information.",
    icon: Microscope,
  },
  {
    title: "Quality Documentation",
    description:
      "An emphasis on reviewing supporting analytical records and documentation.",
    icon: ClipboardList,
  },
  {
    title: "Transparency",
    description:
      "Clear communication about available information and its review status.",
    icon: BookOpen,
  },
];

export default function About() {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="relative isolate overflow-hidden bg-[#faf9ff] py-12 text-[#2b1055] md:py-20"
    >
      {/* BACKGROUND */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `
            radial-gradient(
              ellipse at 100% 0%,
              rgba(101, 0, 255, 0.08),
              transparent 45%
            ),
            linear-gradient(
              135deg,
              #ffffff,
              #f5f0fc
            )
          `,
        }}
      />

      <div className="site-container">

        {/* INTRODUCTION */}

        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">

          <div>

            <p className="mb-4 text-[11px] font-bold tracking-[0.2em] text-[#6500be]">
              ABOUT PHARMATIDE LABS
            </p>

            <h2
              id="about-heading"
              className="text-[34px] font-bold leading-[1.12] tracking-tight md:text-5xl"
            >
              Science. Quality.

              <span className="block text-[#7900cf]">
                Transparency.
              </span>
            </h2>

            <div
              aria-hidden="true"
              className="my-5 h-[3px] w-14 rounded-full bg-gradient-to-r from-[#6500ff] to-[#c084fc]"
            />

            <p className="max-w-[580px] text-sm leading-7 text-[#514660] md:text-base md:leading-8">
              Pharmatide Labs is developing its
              information platform with an emphasis on
              scientific information, quality
              documentation and clear communication.
            </p>

            <p className="mt-4 max-w-[580px] text-sm leading-7 text-[#514660] md:text-base md:leading-8">
              Our approach is centered around organized
              research classifications and the
              presentation of reviewed supporting
              information as it becomes available.
            </p>

          </div>

          {/* BRAND VISUAL */}

          <div className="relative isolate flex min-h-[240px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#493064] bg-[#160b28] px-6 py-10 text-center md:min-h-[300px]">

            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10"
              style={{
                background: `
                  radial-gradient(
                    circle at 50% 40%,
                    rgba(139,18,207,0.38),
                    transparent 65%
                  ),
                  linear-gradient(
                    135deg,
                    #09070d,
                    #2b1055
                  )
                `,
              }}
            />

            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10 opacity-25"
              style={{
                backgroundImage: `
                  linear-gradient(
                    rgba(192,132,252,0.12) 1px,
                    transparent 1px
                  ),
                  linear-gradient(
                    90deg,
                    rgba(192,132,252,0.12) 1px,
                    transparent 1px
                  )
                `,
                backgroundSize: "32px 32px",
              }}
            />

            <div
              aria-hidden="true"
              className="absolute aspect-square w-[220px] rounded-full border border-purple-400/15"
            />

            <div
              aria-hidden="true"
              className="absolute aspect-square w-[180px] rounded-full border border-dashed border-purple-400/20"
            />

            <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-purple-300/30 bg-[#2b1055] shadow-[0_0_50px_rgba(139,18,207,0.35)]">

              <Dna
                size={54}
                strokeWidth={1.3}
                className="text-[#e9d5ff]"
                aria-hidden="true"
              />

            </div>

            <p className="relative text-[10px] font-bold tracking-[0.2em] text-[#c084fc]">
              PHARMATIDE LABS
            </p>

            <p className="relative mt-3 text-2xl font-bold leading-tight text-white md:text-3xl">
              Where Science
              <span className="block text-[#c084fc]">
                Meets Purity.
              </span>
            </p>

          </div>

        </div>

        {/* CORE PRINCIPLES */}

        <ul className="mt-8 grid gap-3 md:mt-12 md:grid-cols-3 md:gap-5">

          {principles.map((principle) => {
            const Icon = principle.icon;

            return (
              <li
                key={principle.title}
                className="rounded-xl border border-[#e1d6ef] bg-white p-5 md:p-6"
              >
                <div className="flex items-center gap-4 md:flex-col md:items-start">

                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f2e9ff] text-[#7900cf]">

                    <Icon
                      size={25}
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />

                  </div>

                  <div>

                    <h3 className="text-base font-bold text-[#2b1055] md:text-lg">
                      {principle.title}
                    </h3>

                    <p className="mt-2 text-[13px] leading-relaxed text-[#62566f] md:text-sm">
                      {principle.description}
                    </p>

                  </div>
                </div>
              </li>
            );
          })}

        </ul>

      </div>
    </section>
  );
}
