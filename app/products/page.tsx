import type { Metadata } from "next";

import Link from "next/link";

import {
  ArrowLeft,
  ArrowRight,
  Package,
} from "lucide-react";

import {
  getStorefrontCatalog,
} from "@/lib/products/storefront-catalog";

import {
  getPublicPrices,
} from "@/lib/products/public-pricing";

import PublicProductCard from
  "@/components/products/PublicProductCard";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

export const metadata: Metadata = {
  title: "Products",
  description:
    "Explore Pharmatide Labs product information and supporting documentation.",
};

interface ProductsPageProps {
  searchParams: Promise<{
    page?: string | string[];
  }>;
}

export default async function ProductsPage({
  searchParams,
}: ProductsPageProps) {

  const params = await searchParams;

  const requestedPage =
    typeof params.page === "string" &&
    /^[1-9][0-9]{0,7}$/.test(params.page)
      ? Number(params.page)
      : 1;

  const offset =
    (requestedPage - 1) * PAGE_SIZE;

  const [catalog, pricing] =
    await Promise.all([

      getStorefrontCatalog(
        PAGE_SIZE,
        offset
      ),

      getPublicPrices(),

    ]);

  const products =
    catalog.status === "success"
      ? catalog.products
      : [];

  const totalProducts =
    catalog.status === "success"
      ? catalog.totalProducts
      : 0;

  const totalPages =
    Math.ceil(totalProducts / PAGE_SIZE);

  const invalidPage =
    catalog.status === "success" &&
    requestedPage > Math.max(1, totalPages);

  return (

    <main className="min-h-screen bg-[#09070d] text-white">

      <section className="border-b border-[#39264e] bg-gradient-to-br from-[#09070d] to-[#210d40] py-8 md:py-12">

        <div className="site-container">

          <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">
            PHARMATIDE LABS
          </p>

          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">

            Product{" "}

            <span className="text-[#c084fc]">
              Information
            </span>

          </h1>

          <p className="mt-4 max-w-xl text-sm leading-7 text-[#b9afc9]">
            Explore our product information and
            supporting documentation.
          </p>

        </div>

      </section>

      <section
        aria-label="Product information catalog"
        className="site-container py-8 md:py-12"
      >

        {catalog.status === "unavailable" ? (

          <div className="rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center">

            <h2 className="text-lg font-semibold">
              Catalog temporarily unavailable
            </h2>

            <p className="mt-3 text-sm text-[#b9afc9]">
              Product information could not be
              retrieved. Please try again.
            </p>

            <Link
              href="/products"
              className="mt-4 inline-flex min-h-11 items-center font-medium text-purple-300"
            >
              Refresh Catalog
            </Link>

          </div>

        ) : invalidPage ? (

          <div className="rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center">

            <p className="text-sm text-[#b9afc9]">
              This catalog page is unavailable.
            </p>

            <Link
              href="/products"
              className="mt-4 inline-flex min-h-11 items-center font-medium text-purple-300"
            >
              Return to All Products
            </Link>

          </div>

        ) : products.length === 0 ? (

          <div className="flex flex-col items-center gap-4 rounded-xl border border-[#493064] bg-[#110d19] p-8 text-center">

            <Package
              size={38}
              className="text-purple-400"
              aria-hidden="true"
            />

            <h2 className="text-lg font-semibold">
              Product information pending
            </h2>

            <p className="max-w-md text-sm leading-relaxed text-[#b9afc9]">
              Verified product information will
              appear here when available.
            </p>

          </div>

        ) : (

          <>

            <div className="mb-5 border-b border-[#39264e] pb-4">

              <p className="text-sm text-[#b9afc9]">

                {totalProducts}{" "}

                {totalProducts === 1
                  ? "Product"
                  : "Products"}

              </p>

            </div>

            <ul className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">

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

            {totalPages > 1 && (

              <nav
                aria-label="Catalog pagination"
                className="mt-8 flex flex-wrap items-center justify-center gap-3"
              >

                {requestedPage > 1 && (

                  <Link
                    href={
                      `/products?page=${requestedPage - 1}`
                    }
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-[#493064] px-3 text-sm text-purple-300"
                  >

                    <ArrowLeft size={16} />

                    Previous

                  </Link>

                )}

                <span className="px-2 text-xs text-[#b9afc9] sm:text-sm">

                  Page {requestedPage} of {totalPages}

                </span>

                {requestedPage < totalPages && (

                  <Link
                    href={
                      `/products?page=${requestedPage + 1}`
                    }
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-[#493064] px-3 text-sm text-purple-300"
                  >

                    Next

                    <ArrowRight size={16} />

                  </Link>

                )}

              </nav>

            )}

            <p className="mx-auto mt-8 max-w-2xl text-center text-xs leading-relaxed text-[#b9afc9]">
              Placeholder prices are not purchase
              offers. Purchasing is currently
              unavailable.
            </p>

          </>

        )}

      </section>

    </main>

  );
}
