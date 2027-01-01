
import Link from "next/link";

import {
  Activity,
  FlaskConical,
  Network,
  Zap,
  Brain,
  Dna,
  Microscope,
  ArrowRight,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import {
  getStorefrontCollections,
} from "@/lib/products/storefront-collections";


// =================================================
// COLLECTION ICONS
//
// Future collections automatically receive
// the default Microscope icon.
// =================================================

const collectionIcons: Record<string, LucideIcon> = {

  "recovery-research": Activity,

  "glp-research": FlaskConical,

  "growth-research": Network,

  "metabolic-research": Zap,

  "cognitive-stress-research": Brain,

  "skin-cellular-research": Dna,

};


// =================================================
// RESEARCH COLLECTIONS
// =================================================

export default async function ResearchCollections() {

  const result =
    await getStorefrontCollections();

  const collections =
    result.status === "success"
      ? result.collections
      : [];

  const databaseMode =
    process.env.PL_CATALOG_SOURCE === "database";

  return (

    <section
      id="research-areas"
      aria-labelledby="research-areas-title"
      className="relative isolate overflow-hidden bg-[#09070d] py-12 md:py-20"
    >

      {/* SECTION BACKGROUND */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `
            radial-gradient(
              ellipse at 50% 0%,
              rgba(101, 0, 255, 0.16),
              transparent 55%
            ),
            radial-gradient(
              ellipse at 100% 100%,
              rgba(139, 18, 207, 0.08),
              transparent 45%
            )
          `,
        }}
      />

      <div className="site-container">


        {/* SECTION HEADING */}

        <div className="mb-8 text-center md:mb-12">

          <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">

            PHARMATIDE LABS

          </p>

          <h2
            id="research-areas-title"
            className="text-[32px] font-bold leading-tight tracking-tight text-white md:text-5xl"
          >

            Research{" "}

            <span className="bg-gradient-to-r from-[#c084fc] to-[#e9d5ff] bg-clip-text text-transparent">

              Areas

            </span>

          </h2>

          <div
            aria-hidden="true"
            className="mx-auto mt-5 h-[2px] w-14 bg-gradient-to-r from-[#6500ff] to-[#c084fc]"
          />

          <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-[#b9afc9] md:text-base">

            Explore our scientific research
            classifications.

          </p>

        </div>


        {/* COLLECTION AVAILABILITY */}

        {result.status === "unavailable" ? (

          <div className="mx-auto max-w-xl rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center">

            <p className="text-sm leading-relaxed text-[#b9afc9]">

              Research classifications are
              temporarily unavailable.

            </p>

          </div>

        ) : collections.length === 0 ? (

          <div className="mx-auto max-w-xl rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center">

            <Microscope
              size={32}
              className="mx-auto mb-3 text-purple-400"
              aria-hidden="true"
            />

            <p className="text-sm leading-relaxed text-[#b9afc9]">

              Published research classifications
              will appear here when available.

            </p>

          </div>

        ) : (


          /* =======================================
             RESEARCH COLLECTION GRID

             Preserve saved database display order.
             Do not apply alphabetical sorting.
          ======================================== */

          <ul className="mx-auto grid max-w-[1100px] grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 lg:gap-6">

            {collections.map((collection) => {

              const Icon =
                Object.prototype.hasOwnProperty.call(
                  collectionIcons,
                  collection.slug
                )
                  ? collectionIcons[collection.slug]
                  : Microscope;


              const collectionHref =
                `/research/${encodeURIComponent(collection.slug)}`;


              // ===================================
              // SHARED COLLECTION CARD CONTENT
              // ===================================

              const cardContent = (

                <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-[15px] bg-[#110d19]">


                  {/* SCIENTIFIC ILLUSTRATION */}

                  <div
                    aria-hidden="true"
                    className="relative isolate flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-purple-400/10"
                    style={{
                      background: `
                        radial-gradient(
                          circle at 50% 50%,
                          rgba(101, 0, 255, 0.26),
                          transparent 62%
                        ),
                        linear-gradient(
                          135deg,
                          #201033,
                          #10091c
                        )
                      `,
                    }}
                  >

                    <div
                      className="pointer-events-none absolute inset-0 -z-10 opacity-30"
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
                        backgroundSize: "24px 24px",
                      }}
                    />


                    {/* ORBITAL RINGS */}

                    <div className="absolute aspect-square w-[78%] rounded-full border border-purple-400/15" />

                    <div className="absolute aspect-square w-[64%] rounded-full border border-dashed border-purple-400/25" />

                    <div className="absolute aspect-square w-[50%] rounded-full border border-purple-300/20" />

                    <div className="absolute aspect-square w-[38%] rounded-full bg-purple-600/20 blur-2xl" />


                    {/* COLLECTION ICON */}

                    <div className="relative flex aspect-square w-[42%] max-w-[100px] items-center justify-center rounded-2xl border border-purple-300/30 bg-[#25143d] shadow-[0_0_35px_rgba(139,18,207,0.20)] transition-transform duration-200 group-hover:scale-105">

                      <Icon
                        strokeWidth={1.3}
                        className="h-[55%] w-[55%] text-[#e9d5ff]"
                      />

                    </div>

                  </div>


                  {/* COLLECTION INFORMATION */}

                  <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 px-2.5 py-4 text-center sm:px-5 sm:py-6">

                    <h3 className="break-words text-[13px] font-semibold leading-snug text-[#faf9ff] transition-colors group-hover:text-purple-300 sm:text-base lg:text-lg">

                      {collection.name}

                    </h3>


                    {/* EXISTING COLLECTION DESCRIPTION */}

                    {collection.description && (

                      <p className="w-full whitespace-pre-line break-words text-xs leading-relaxed text-[#b9afc9] sm:text-sm">

                        {collection.description}

                      </p>

                    )}


                    {/* DYNAMIC PRODUCT COUNT */}

                    {collection.productCount !== null && (

                      <p className="text-xs text-purple-300">

                        {collection.productCount}

                        {" "}

                        {collection.productCount === 1
                          ? "Product record"
                          : "Product records"}

                      </p>

                    )}


                    {/* COLLECTION NAVIGATION LABEL */}

                    {databaseMode && (

                      <span className="mt-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-purple-300 transition-colors group-hover:text-purple-100 sm:text-sm">

                        View Collection

                        <ArrowRight
                          size={15}
                          aria-hidden="true"
                          className="shrink-0 transition-transform group-hover:translate-x-1"
                        />

                      </span>

                    )}

                  </div>


                  {/* BOTTOM ACCENT */}

                  <div
                    aria-hidden="true"
                    className="mx-auto h-px w-1/2 bg-gradient-to-r from-transparent via-purple-400/50 to-transparent"
                  />

                </article>

              );


              // ===================================
              // CLICKABLE COLLECTION CARD
              // ===================================

              return (

                <li

                  key={collection.slug}

                  className="relative min-w-0 rounded-2xl p-px"

                  style={{
                    background: `
                      linear-gradient(
                        145deg,
                        #79658e 0%,
                        #493064 30%,
                        #22172f 65%,
                        #58416f 100%
                      )
                    `,
                  }}

                >

                  {databaseMode ? (

                    <Link

                      href={collectionHref}

                      prefetch={false}

                      aria-label={
                        `View ${collection.name} collection`
                      }

                      className="group block h-full rounded-[15px] outline-none transition-shadow hover:shadow-[0_0_25px_rgba(139,18,207,0.18)] focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09070d]"

                    >

                      {cardContent}

                    </Link>

                  ) : (

                    cardContent

                  )}

                </li>

              );

            })}

          </ul>

        )}


        {/* RESEARCH INFORMATION NOTICE */}

        <p className="mx-auto mt-7 max-w-[650px] text-center text-xs leading-relaxed text-[#b9afc9] md:mt-10 md:text-sm">

          Research classifications and supporting
          scientific documentation remain subject
          to review.

        </p>

      </div>

    </section>

  );

}
