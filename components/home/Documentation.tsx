
import {
  FileText,
  FileSearch,
  FlaskConical,
  Layers,
  Info,
} from "lucide-react";

const documentationTypes = [
  {
    title: "Certificates of Analysis",
    description:
      "Laboratory analytical reports associated with individual product batches.",
    icon: FlaskConical,
  },
  {
    title: "Batch & Lot Records",
    description:
      "Supporting records organized by product and individual lot reference.",
    icon: Layers,
  },
  {
    title: "Scientific Specifications",
    description:
      "Reviewed scientific and technical product information.",
    icon: FileSearch,
  },
];

export default function Documentation() {
  return (
    <section
      id="documentation"
      aria-labelledby="documentation-heading"
      className="relative isolate overflow-hidden bg-[#110d19] py-12 text-white md:py-20"
    >
      {/* BACKGROUND */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `
            radial-gradient(
              ellipse at 0% 100%,
              rgba(101,0,255,0.12),
              transparent 55%
            ),
            linear-gradient(
              145deg,
              #110d19,
              #170d25
            )
          `,
        }}
      />

      <div className="site-container">

        {/* SECTION HEADING */}

        <div className="mx-auto mb-8 max-w-[720px] text-center md:mb-12">

          <p className="mb-4 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">
            DOCUMENTATION CENTER
          </p>

          <h2
            id="documentation-heading"
            className="text-[32px] font-bold leading-tight tracking-tight md:text-5xl"
          >
            Information &amp;{" "}

            <span className="text-[#c084fc]">
              Quality Records
            </span>

          </h2>

          <div
            aria-hidden="true"
            className="mx-auto my-5 h-[2px] w-14 bg-gradient-to-r from-[#6500ff] to-[#c084fc]"
          />

          <p className="text-sm leading-7 text-[#b9afc9] md:text-base">
            A centralized location for reviewed
            scientific information and supporting
            analytical documentation as it becomes
            available.
          </p>

        </div>

        {/* DOCUMENTATION CATEGORIES */}

        <ul className="mx-auto grid max-w-[1100px] gap-3 md:grid-cols-3 md:gap-5">

          {documentationTypes.map((document) => {
            const Icon = document.icon;

            return (
              <li
                key={document.title}
                className="rounded-xl border border-[#493064] bg-gradient-to-b from-[#20152f] to-[#171020] p-5 md:p-6"
              >

                <div className="flex items-start gap-4 md:flex-col">

                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-purple-400/20 bg-purple-500/10 text-[#c084fc]">

                    <Icon
                      size={25}
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />

                  </div>

                  <div>

                    <h3 className="text-base font-semibold text-white md:text-lg">
                      {document.title}
                    </h3>

                    <p className="mt-2 text-[13px] leading-relaxed text-[#b9afc9] md:text-sm">
                      {document.description}
                    </p>

                  </div>

                </div>

                <div className="mt-5 border-t border-purple-400/10 pt-4">

                  <span className="inline-flex items-center gap-2 text-xs text-[#c7b7dc]">

                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#a78bba]"
                    />

                    Not yet available

                  </span>

                </div>

              </li>
            );
          })}

        </ul>

        {/* DOCUMENTATION STATUS */}

        <div className="mx-auto mt-6 max-w-[1100px] rounded-xl border border-[#493064] bg-[#1b1428] p-5 md:mt-8 md:p-6">

          <div className="flex items-start gap-4">

            <FileText
              size={30}
              strokeWidth={1.6}
              className="shrink-0 text-[#c084fc]"
              aria-hidden="true"
            />

            <div>

              <h3 className="text-base font-semibold text-white md:text-lg">
                Documentation Status
              </h3>

              <p className="mt-2 text-sm leading-7 text-[#b9afc9]">
                Product documentation is currently
                undergoing review and preparation.
                Supporting records will be made
                available following the appropriate
                review process.
              </p>

            </div>

          </div>

        </div>

        {/* INFORMATION NOTICE */}

        <div className="mx-auto mt-6 flex max-w-[680px] items-start justify-center gap-2 text-[#b9afc9]">

          <Info
            size={15}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <p className="text-xs leading-relaxed">
            Documentation categories do not indicate
            that testing, certification or independent
            verification has been completed.
          </p>

        </div>

      </div>
    </section>
  );
}
