
import type { Metadata } from "next";

import Link from "next/link";

import { notFound } from "next/navigation";

import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Package,
  AlertCircle,
} from "lucide-react";

import {
  getStorefrontCollectionCatalog,
} from "@/lib/products/storefront-catalog";

import {
  getPublicPrices,
} from "@/lib/products/public-pricing";

import PublicProductCard from
  "@/components/products/PublicProductCard";


// =================================================
// PAGE CONFIGURATION
// =================================================

export const dynamic = "force-dynamic";

export const revalidate = 0;

const PAGE_SIZE = 24;

const MAX_PAGE =
  Math.floor(2147483647 / PAGE_SIZE) + 1;


// =================================================
// TYPES
// =================================================

interface CollectionPageProps {

  params: Promise<{
    slug: string;
  }>;

  searchParams: Promise<{
    page?: string | string[];
  }>;

}


// =================================================
// PAGINATION HELPERS
// =================================================

function getPageNumber(
  value: unknown
): number {

  if (
    typeof value !== "string" ||
    !/^[1-9]\d{0,8}$/.test(value)
  ) {
    return 1;
  }

  const page = Number(value);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > MAX_PAGE
  ) {
    return 1;
  }

  return page;

}


function getCollectionHref(

  slug: string,

  page = 1

): string {

  const path =
    `/research/${encodeURIComponent(slug)}`;

  return page === 1

    ? path

    : `${path}?page=${page}`;

}


// =================================================
// DYNAMIC PAGE METADATA
//
// Preserve existing development-stage
// search engine indexing restrictions.
//
// No fabricated collection descriptions.
// =================================================

export async function generateMetadata({

  params,

}: CollectionPageProps): Promise<Metadata> {

  const { slug } = await params;

  const result =
    await getStorefrontCollectionCatalog(

      slug,

      PAGE_SIZE,

      0

    );


  if (result.status !== "success") {

    return {

      title: "Research Collection",

      robots: {
        index: false,
        follow: false,
      },

    };

  }


  return {

    title: result.collection.name,

    description:
      result.collection.description?.trim() ||
      undefined,

    alternates: {

      canonical:
        `https://pharmatidelabs.com/research/${result.collection.slug}`,

    },

    robots: {
      index: false,
      follow: false,
    },

  };

}


// =================================================
// MAIN DYNAMIC COLLECTION PAGE
// =================================================

export default async function ResearchCollectionPage({

  params,

  searchParams,

}: CollectionPageProps) {


  // ===============================================
  // RESOLVE COLLECTION AND PAGE NUMBER
  // ===============================================

  const { slug } = await params;

  const query = await searchParams;

  const page = getPageNumber(query.page);

  const offset = (page - 1) * PAGE_SIZE;


  // ===============================================
  // LOAD VERIFIED COLLECTION AND PUBLIC PRICES
  //
  // Database ordering is applied before pagination.
  // No additional alphabetical sorting.
  // ===============================================

  const [catalog, pricing] =
    await Promise.all([

      getStorefrontCollectionCatalog(

        slug,

        PAGE_SIZE,

        offset

      ),

      getPublicPrices(),

    ]);


  // ===============================================
  // UNPUBLISHED OR NONEXISTENT COLLECTION
  // ===============================================

  if (catalog.status === "missing") {

    notFound();

  }


  // ===============================================
  // TEMPORARY DATABASE FAILURE
  //
  // Do not fabricate products or incorrectly
  // report an unavailable collection as missing.
  // ===============================================

  if (catalog.status === "unavailable") {

    return (

      <main className="min-h-[65vh] bg-[#09070d] py-12 text-white md:py-20">

        <div className="site-container">

          <div className="mx-auto max-w-xl space-y-5 rounded-2xl border border-[#493064] bg-[#110d19] p-6 text-center md:p-10">

            <AlertCircle

              size={38}

              className="mx-auto text-purple-400"

              aria-hidden="true"

            />

            <h1 className="text-2xl font-bold">

              Collection Temporarily Unavailable

            </h1>

            <p className="text-sm leading-relaxed text-[#b9afc9]">

              Research collection information
              could not be retrieved.
              Please try again.

            </p>

            <div className="flex flex-col justify-center gap-3 sm:flex-row">

              <Link

                href={getCollectionHref(slug, page)}

                className="button-primary min-h-[48px]"

              >

                Try Again

              </Link>

              <Link

                href="/#research-areas"

                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-[#493064] px-5 text-sm font-semibold text-purple-200"

              >

                <ArrowLeft

                  size={17}

                  aria-hidden="true"

                />

                Research Areas

              </Link>

            </div>

          </div>

        </div>

      </main>

    );

  }


  // ===============================================
  // COLLECTION DATA
  // ===============================================

  const collection = catalog.collection;

  const products = catalog.products;

  const totalProducts = catalog.totalProducts;

  const totalPages = Math.max(

    1,

    Math.ceil(totalProducts / PAGE_SIZE)

  );


  // ===============================================
  // HANDLE OUT-OF-RANGE PAGINATION
  // ===============================================

  if (page > totalPages) {

    return (

      <main className="min-h-[65vh] bg-[#09070d] py-12 text-white">

        <div className="site-container">

          <div className="mx-auto max-w-xl space-y-5 rounded-2xl border border-[#493064] bg-[#110d19] p-6 text-center">

            <h1 className="text-2xl font-bold">

              Page Unavailable

            </h1>

            <p className="text-sm text-[#b9afc9]">

              This page is outside the current
              collection catalog.

            </p>

            <Link

              href={getCollectionHref(collection.slug)}

              className="button-primary min-h-[48px]"

            >

              Return to {collection.name}

            </Link>

          </div>

        </div>

      </main>

    );

  }


  const firstProduct =

    totalProducts > 0

      ? offset + 1

      : 0;


  const lastProduct = Math.min(

    offset + products.length,

    totalProducts

  );


  // ===============================================
  // STOREFRONT COLLECTION INTERFACE
  // ===============================================

  return (

    <main className="min-h-screen bg-[#09070d] text-white">


      {/* =========================================
          COLLECTION HEADER
      ========================================== */}

      <section

        aria-labelledby="collection-heading"

        className="relative isolate overflow-hidden border-b border-[#30243f] py-8 md:py-14"

      >

        <div

          aria-hidden="true"

          className="pointer-events-none absolute inset-0 -z-10"

          style={{

            background: `
              radial-gradient(
                ellipse at 50% 0%,
                rgba(101,0,255,0.15),
                transparent 65%
              )
            `,

          }}

        />

        <div className="site-container">


          {/* BREADCRUMB NAVIGATION */}

          <nav

            aria-label="Breadcrumb"

            className="mb-7 flex flex-wrap items-center gap-2 text-xs text-[#b9afc9] md:text-sm"

          >

            <Link

              href="/"

              className="hover:text-purple-300"

            >

              Home

            </Link>

            <ChevronRight

              size={14}

              aria-hidden="true"

            />

            <Link

              href="/#research-areas"

              className="hover:text-purple-300"

            >

              Research Areas

            </Link>

            <ChevronRight

              size={14}

              aria-hidden="true"

            />

            <span

              aria-current="page"

              className="font-medium text-purple-200"

            >

              {collection.name}

            </span>

          </nav>


          {/* COLLECTION TITLE */}

          <div className="mx-auto max-w-3xl text-center">

            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#62449c] bg-[#211331] md:h-16 md:w-16">

              <FlaskConical

                size={29}

                className="text-purple-300"

                aria-hidden="true"

              />

            </div>

            <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">

              PHARMATIDE LABS

            </p>

            <h1

              id="collection-heading"

              className="break-words text-3xl font-bold tracking-tight md:text-5xl"

            >

              {collection.name}

            </h1>

            <div

              aria-hidden="true"

              className="mx-auto my-5 h-[2px] w-14 bg-gradient-to-r from-[#6500ff] to-[#c084fc]"

            />


            {/* DATABASE COLLECTION DESCRIPTION */}

            {collection.description?.trim() && (

              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-[#b9afc9] md:text-base">

                {collection.description}

              </p>

            )}


            {/* PRODUCT COUNT */}

            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#493064] bg-[#211331] px-4 py-2 text-xs font-medium text-purple-200">

              <Package

                size={16}

                aria-hidden="true"

              />

              {totalProducts.toLocaleString("en-US")}

              {" "}

              {totalProducts === 1

                ? "Product"

                : "Products"}

            </div>

          </div>

        </div>

      </section>


      {/* =========================================
          COLLECTION PRODUCT GRID
      ========================================== */}

      <section

        aria-label={`${collection.name} products`}

        className="py-8 md:py-14"

      >

        <div className="site-container">


          {/* PRODUCT GRID HEADER */}

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">

            <h2 className="text-xl font-bold md:text-2xl">

              Collection Products

            </h2>

            <p className="text-xs text-[#b9afc9] md:text-sm">

              Showing {firstProduct}

              {" to "}

              {lastProduct}

              {" of "}

              {totalProducts}

              {" products"}

            </p>

          </div>


          {/* EMPTY COLLECTION */}

          {products.length === 0 ? (

            <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-2xl border border-[#493064] bg-[#110d19] p-6 text-center">

              <Package

                size={38}

                className="text-purple-400"

                aria-hidden="true"

              />

              <h3 className="font-semibold">

                No Products Currently Available

              </h3>

              <p className="max-w-sm text-sm leading-relaxed text-[#b9afc9]">

                Verified product information
                will appear here when available.

              </p>

              <Link

                href="/products"

                className="text-sm font-semibold text-purple-300 hover:underline"

              >

                View All Products

              </Link>

            </div>

          ) : (


            /* ===================================
               SHARED PRODUCT CARDS

               Preserve independently saved
               collection product display order.
            ==================================== */

            <ul className="grid min-w-0 grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">

              {products.map((product) => (

                <PublicProductCard

                  key={product.id}

                  product={product}

                  priceCents={

                    pricing.prices[

                      product.variants[0]?.sku ?? ""

                    ]

                  }

                  pricingUnavailable={

                    pricing.unavailable

                  }

                />

              ))}

            </ul>

          )}


          {/* =====================================
              PAGINATION
          ====================================== */}

          {totalPages > 1 && (

            <nav

              aria-label="Collection pagination"

              className="mt-10 flex flex-wrap items-center justify-center gap-3"

            >

              {page > 1 ? (

                <Link

                  href={getCollectionHref(

                    collection.slug,

                    page - 1

                  )}

                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#493064] bg-[#110d19] px-4 text-sm font-medium text-purple-200 hover:border-purple-500"

                >

                  <ChevronLeft

                    size={18}

                    aria-hidden="true"

                  />

                  Previous

                </Link>

              ) : (

                <span className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#30243f] px-4 text-sm text-gray-500">

                  <ChevronLeft

                    size={18}

                    aria-hidden="true"

                  />

                  Previous

                </span>

              )}


              <span className="px-3 text-sm tabular-nums text-[#b9afc9]">

                Page {page} of {totalPages}

              </span>


              {page < totalPages ? (

                <Link

                  href={getCollectionHref(

                    collection.slug,

                    page + 1

                  )}

                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#493064] bg-[#110d19] px-4 text-sm font-medium text-purple-200 hover:border-purple-500"

                >

                  Next

                  <ChevronRight

                    size={18}

                    aria-hidden="true"

                  />

                </Link>

              ) : (

                <span className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#30243f] px-4 text-sm text-gray-500">

                  Next

                  <ChevronRight

                    size={18}

                    aria-hidden="true"

                  />

                </span>

              )}

            </nav>

          )}


          {/* EXISTING STOREFRONT PURCHASE NOTICE */}

          {products.length > 0 && (

            <p className="mx-auto mt-6 max-w-xl text-center text-xs leading-relaxed text-[#b9afc9]">

              Placeholder prices are not purchase
              offers. Purchasing is currently
              unavailable.

            </p>

          )}

        </div>

      </section>


      {/* =========================================
          CONTINUE EXPLORING
      ========================================== */}

      <section className="border-t border-[#30243f] bg-[#110d19] py-8 md:py-12">

        <div className="site-container">

          <div className="mx-auto max-w-2xl space-y-5 text-center">

            <h2 className="text-xl font-bold md:text-2xl">

              Explore Our Research Catalog

            </h2>

            <div className="grid gap-3 sm:grid-cols-2">

              <Link

                href="/#research-areas"

                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-lg border border-[#62449c] px-5 text-sm font-semibold text-purple-200 hover:bg-[#211331]"

              >

                <ArrowLeft

                  size={18}

                  aria-hidden="true"

                />

                All Research Areas

              </Link>


              <Link

                href="/products"

                className="button-primary min-h-[52px]"

              >

                View All Products

                <ArrowRight

                  size={18}

                  aria-hidden="true"

                />

              </Link>

            </div>

          </div>

        </div>

      </section>

    </main>

  );

}
